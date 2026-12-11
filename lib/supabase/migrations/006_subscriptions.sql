-- ============================================================
-- 006_subscriptions.sql
-- Dodo Payments subscriptions (Base / Pro).
-- Run ONCE in the Supabase SQL editor BEFORE deploying the matching code.
-- Idempotent: safe to re-run.
--
-- Security model (same as payments):
--   * The browser can READ its own subscription row. It can never write any
--     billing table, and it cannot call apply_subscription_event().
--   * Every change comes from the signed Dodo webhook, through ONE function
--     that runs in ONE transaction: record the event id, update the
--     subscription, grant scans, update users.subscription_status.
--   * The same webhook delivered twice, or two different events that describe
--     the same billing period, can never grant scans twice.
-- ============================================================

BEGIN;

-- ---- users.subscription_plan (written only by apply_subscription_event) --
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_subscription_plan_valid'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_subscription_plan_valid
      CHECK (subscription_plan IS NULL OR subscription_plan IN ('base', 'pro'));
  END IF;
END $$;

-- ---- our user  <->  Dodo customer (created by OUR server only) -----------
CREATE TABLE IF NOT EXISTS public.billing_customers (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  dodo_customer_id TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- one row per Dodo subscription ---------------------------------------
CREATE TABLE IF NOT EXISTS public.subscriptions (
  dodo_subscription_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  dodo_customer_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('base', 'pro')),
  status TEXT NOT NULL CHECK (status ~ '^[a-z_]{1,32}$'),
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  last_event_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscriptions_user_idx
  ON public.subscriptions (user_id);

-- ---- one row per billing period that already received its scans ----------
CREATE TABLE IF NOT EXISTS public.subscription_grants (
  dodo_subscription_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  scans_granted INT NOT NULL CHECK (scans_granted > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dodo_subscription_id, period_key)
);

-- ---- webhook ids we have already processed (idempotency) -----------------
CREATE TABLE IF NOT EXISTS public.billing_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  dodo_subscription_id TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- RLS: users may only READ their own subscription ---------------------
ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON public.billing_customers FROM anon, authenticated;
REVOKE ALL ON public.subscription_grants FROM anon, authenticated;
REVOKE ALL ON public.billing_events FROM anon, authenticated;
REVOKE ALL ON public.subscriptions FROM anon, authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;

-- ---- the ONLY writer ------------------------------------------------------
-- Returns one row: outcome + user + how many scans were granted.
--   applied           event processed
--   duplicate         this webhook id was already processed (nothing changed)
--   unknown_customer  customer id is not one our server created
--   user_mismatch     metadata/subscription belongs to a different user
CREATE OR REPLACE FUNCTION public.apply_subscription_event(
  p_webhook_id TEXT,
  p_event_type TEXT,
  p_event_at TIMESTAMPTZ,
  p_subscription_id TEXT,
  p_customer_id TEXT,
  p_plan TEXT,
  p_status TEXT,
  p_period_key TEXT,
  p_period_end TIMESTAMPTZ,
  p_cancel_at_period_end BOOLEAN,
  p_grant_scans INT,
  p_claimed_user_id UUID DEFAULT NULL
) RETURNS TABLE (outcome TEXT, user_id UUID, granted INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID;
  v_existing_user UUID;
  v_inserted INT;
  v_granted INT := 0;
  v_status TEXT;
  v_plan TEXT;
BEGIN
  -- Who is this customer? Only customers our own server created are known.
  SELECT bc.user_id INTO v_user
  FROM public.billing_customers bc
  WHERE bc.dodo_customer_id = p_customer_id;

  IF v_user IS NULL THEN
    RETURN QUERY SELECT 'unknown_customer'::TEXT, NULL::UUID, 0;
    RETURN;
  END IF;

  -- Defence in depth: if the event also names a user, it must be the same one.
  IF p_claimed_user_id IS NOT NULL AND p_claimed_user_id <> v_user THEN
    RETURN QUERY SELECT 'user_mismatch'::TEXT, v_user, 0;
    RETURN;
  END IF;

  -- A subscription id can never move to another user.
  SELECT s.user_id INTO v_existing_user
  FROM public.subscriptions s
  WHERE s.dodo_subscription_id = p_subscription_id;

  IF v_existing_user IS NOT NULL AND v_existing_user <> v_user THEN
    RETURN QUERY SELECT 'user_mismatch'::TEXT, v_user, 0;
    RETURN;
  END IF;

  -- Idempotency: the first writer wins; a concurrent duplicate waits here and
  -- then sees the conflict.
  INSERT INTO public.billing_events (webhook_id, event_type, dodo_subscription_id)
  VALUES (p_webhook_id, p_event_type, p_subscription_id)
  ON CONFLICT (webhook_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN QUERY SELECT 'duplicate'::TEXT, v_user, 0;
    RETURN;
  END IF;

  -- Upsert the subscription. An event older than the one we already applied
  -- is recorded but must not overwrite newer state (webhooks can arrive out
  -- of order).
  INSERT INTO public.subscriptions AS s (
    dodo_subscription_id, user_id, dodo_customer_id, plan, status,
    current_period_end, cancel_at_period_end, last_event_at
  ) VALUES (
    p_subscription_id, v_user, p_customer_id, p_plan, p_status,
    p_period_end, COALESCE(p_cancel_at_period_end, false), p_event_at
  )
  ON CONFLICT (dodo_subscription_id) DO UPDATE
    SET plan = EXCLUDED.plan,
        status = EXCLUDED.status,
        current_period_end = EXCLUDED.current_period_end,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        last_event_at = EXCLUDED.last_event_at,
        updated_at = now()
    WHERE s.last_event_at <= EXCLUDED.last_event_at;

  -- Scans for a paid period: once per (subscription, period), ever, and only
  -- while the subscription is active.
  IF p_grant_scans > 0 AND p_period_key IS NOT NULL AND p_status = 'active' THEN
    INSERT INTO public.subscription_grants (dodo_subscription_id, period_key, scans_granted)
    VALUES (p_subscription_id, p_period_key, p_grant_scans)
    ON CONFLICT (dodo_subscription_id, period_key) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted = 1 THEN
      UPDATE public.users u
      SET scan_credits = u.scan_credits + p_grant_scans,
          updated_at = now()
      WHERE u.id = v_user;
      v_granted := p_grant_scans;
    END IF;
  END IF;

  -- users.subscription_* mirrors the user's best subscription: an active one
  -- wins, otherwise the most recently changed one.
  SELECT s.status, s.plan INTO v_status, v_plan
  FROM public.subscriptions s
  WHERE s.user_id = v_user
  ORDER BY (s.status = 'active') DESC, s.last_event_at DESC
  LIMIT 1;

  UPDATE public.users u
  SET subscription_status = v_status,
      subscription_plan = CASE WHEN v_status = 'active' THEN v_plan ELSE NULL END,
      updated_at = now()
  WHERE u.id = v_user;

  RETURN QUERY SELECT 'applied'::TEXT, v_user, v_granted;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_subscription_event(
  TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, INT, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_subscription_event(
  TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, INT, UUID
) TO service_role;

COMMIT;
