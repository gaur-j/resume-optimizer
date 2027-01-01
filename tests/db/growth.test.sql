BEGIN;
INSERT INTO auth.users(id,email) VALUES
  ('abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa','history-a@example.test'),
  ('bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb','history-b@example.test');
INSERT INTO scans(id,user_id,jd_text,resume_text,ats_score,result_json,created_at) VALUES
  ('dddddddd-aaaa-aaaa-aaaa-aaaaaaaaaaaa','abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Web Developer','A',62,'{}',now() - interval '1 day'),
  ('eeeeeeee-aaaa-aaaa-aaaa-aaaaaaaaaaaa','abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '  WEB   developer  ','B',82,'{}',now()),
  ('ffffffff-aaaa-aaaa-aaaa-aaaaaaaaaaaa','abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Web developer','',NULL,NULL,now()),
  ('dddddddd-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Web developer','B',95,'{}',now());

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
INSERT INTO resume_versions(scan_id,name,decisions) VALUES ('eeeeeeee-aaaa-aaaa-aaaa-aaaaaaaaaaaa','First pass','[[1,0]]');
DO $$
BEGIN
  IF (SELECT count(*) FROM scan_history) <> 2 OR NOT EXISTS
    (SELECT FROM scan_history WHERE position = 1 AND previous_score = 62 AND scans_for_job = 2)
    THEN RAISE EXCEPTION 'history grouping failed'; END IF;
  IF (SELECT count(*) FROM resume_versions) <> 1 THEN RAISE EXCEPTION 'version unavailable'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
DO $$ BEGIN
  IF EXISTS (SELECT FROM resume_versions) THEN RAISE EXCEPTION 'unexpected version visible'; END IF;
END $$;
RESET ROLE;
SELECT tests.denied('authenticated', 'bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  $$INSERT INTO resume_versions(scan_id,name,decisions) VALUES ('eeeeeeee-aaaa-aaaa-aaaa-aaaaaaaaaaaa','other','[]')$$,
  'versions belong to the scan owner');
ROLLBACK;

BEGIN;
INSERT INTO auth.users(id,email) VALUES
  ('abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa','invite-a@example.test'),
  ('bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb','invite-b@example.test');
UPDATE users SET created_at = now() - interval '1 day'
 WHERE id = 'abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
INSERT INTO scans(id,user_id,jd_text,resume_text,ats_score,result_json) VALUES
  ('dddddddd-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Job','Resume',81,'{}');
SELECT tests.denied('authenticated','bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  $$SELECT public.reward_first_scan(null,null,null,now())$$, 'only server can grant invite credits');
DO $$
DECLARE
  a uuid := 'abababab-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  b uuid := 'bcbcbcbc-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  scan uuid := 'dddddddd-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  code uuid := (SELECT invite_code FROM users WHERE id = a);
  opened timestamptz := now() - interval '1 hour';
BEGIN
  PERFORM tests.ok(NOT reward_first_scan(b,scan,code,now()+interval '1 day'), 'invitation precedes signup');
  PERFORM tests.ok(NOT reward_first_scan(b,scan,(SELECT invite_code FROM users WHERE id=b),now()), 'no self referral');
  PERFORM tests.ok(reward_first_scan(b,scan,code,opened),'first full scan rewards both accounts');
  PERFORM tests.ok(NOT reward_first_scan(b,scan,code,opened),'retry cannot grant twice');
  PERFORM tests.ok((SELECT count(*)=2 FROM users WHERE id IN (a,b) AND scan_credits=4 AND total_paid_scans=0),
    'each receives one bonus, paid tier unchanged');
END $$;
ROLLBACK;