-- ============================================================
-- 005_feedback.sql
-- In-app "Was this score helpful?" feedback from the results panel.
-- Run ONCE in the Supabase SQL editor BEFORE deploying the matching code.
-- Idempotent: safe to re-run.
--
-- Users can insert/read/update only their OWN rows (RLS). You read everyone's
-- feedback in the Supabase Table Editor (service role bypasses RLS).
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  helpful BOOLEAN NOT NULL,
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 1000),
  overall_score INT CHECK (overall_score IS NULL OR overall_score BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feedback_created_at_idx
  ON public.feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_user_created_idx
  ON public.feedback (user_id, created_at DESC);

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedback_insert_own" ON public.feedback;
CREATE POLICY "feedback_insert_own" ON public.feedback
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "feedback_select_own" ON public.feedback;
CREATE POLICY "feedback_select_own" ON public.feedback
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "feedback_update_own" ON public.feedback;
CREATE POLICY "feedback_update_own" ON public.feedback
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.feedback TO authenticated;

COMMIT;