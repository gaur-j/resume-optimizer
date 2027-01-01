-- Apply before deploying dashboard history. Requires Postgres 15+ for security_invoker.
BEGIN;
ALTER TABLE public.scans ADD COLUMN IF NOT EXISTS job_key text
  GENERATED ALWAYS AS (md5(lower(trim(regexp_replace(jd_text, '[[:space:]]+', ' ', 'g'))))) STORED;

CREATE INDEX IF NOT EXISTS scans_job_history_idx ON public.scans
  (user_id, job_key, created_at DESC, id DESC) WHERE result_json IS NOT NULL;

-- Rank before pagination so a previous scan can be on a different page.
CREATE OR REPLACE VIEW public.scan_history WITH (security_invoker = true) AS
SELECT id, user_id, created_at, job_key, ats_score,
  left(coalesce(nullif(btrim(result_json->>'job_title'), ''),
    nullif(split_part(btrim(jd_text), E'\n', 1), ''), 'Untitled job'), 96) AS job_title,
  row_number() OVER w AS position,
  count(*) OVER (PARTITION BY user_id, job_key) AS scans_for_job,
  lead(id) OVER w AS previous_id,
  lead(ats_score) OVER w AS previous_score
FROM public.scans
WHERE user_id = (SELECT auth.uid()) AND result_json IS NOT NULL AND ats_score IS NOT NULL
WINDOW w AS (PARTITION BY user_id, job_key ORDER BY created_at DESC, id DESC);
REVOKE ALL ON public.scan_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.scan_history TO authenticated;

-- Only line and option indices are needed to reproduce edits against an immutable scan.
CREATE TABLE IF NOT EXISTS public.resume_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id uuid NOT NULL REFERENCES public.scans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 72),
  decisions jsonb NOT NULL CHECK (jsonb_typeof(decisions) = 'array'
    AND jsonb_array_length(decisions) <= 100 AND octet_length(decisions::text) <= 8192),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resume_versions_scan_idx ON public.resume_versions(scan_id, created_at DESC);
ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resume_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE, INSERT (scan_id,name,decisions) ON public.resume_versions TO authenticated;
DROP POLICY IF EXISTS version_owner ON public.resume_versions;
CREATE POLICY version_owner ON public.resume_versions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = scan_id
    AND s.user_id = (SELECT auth.uid()) AND s.result_json IS NOT NULL));
COMMIT;