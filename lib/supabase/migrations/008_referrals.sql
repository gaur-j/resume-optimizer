-- Service-only referral settlement. Bonus scans never change paid plan access.
BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS invite_code uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS users_invite_code_idx ON public.users(invite_code);
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS referrals_rewarded_once_idx ON public.referrals(referred_id)
  WHERE status = 'rewarded';

CREATE OR REPLACE FUNCTION public.reward_first_scan(p_user uuid, p_scan uuid, p_code uuid, p_opened timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inviter uuid;
BEGIN
    SELECT id INTO inviter FROM public.users
    WHERE invite_code = p_code AND id <> p_user AND created_at <= p_opened;
  IF inviter IS NULL OR p_opened < now() - interval '7 days' THEN RETURN false; END IF;
  -- Only a new account, referred before signup, with a completed first report.
  IF NOT EXISTS (SELECT FROM public.users WHERE id = p_user AND created_at >= p_opened)
    OR NOT EXISTS (SELECT FROM public.scans WHERE id = p_scan AND user_id = p_user
        AND result_json IS NOT NULL AND ats_score IS NOT NULL)
    OR EXISTS (SELECT FROM public.scans WHERE user_id = p_user AND id <> p_scan
        AND result_json IS NOT NULL AND ats_score IS NOT NULL) THEN RETURN false; END IF;
  INSERT INTO public.referrals(referrer_id, referred_id, status)
    VALUES (inviter, p_user, 'rewarded') ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.users SET scan_credits = scan_credits + 1 WHERE id IN (p_user, inviter);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reward_first_scan(uuid,uuid,uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reward_first_scan(uuid,uuid,uuid,timestamptz) TO service_role;
COMMIT;