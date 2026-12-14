-- Security / correctness hardening (2026-12-14 review). Idempotent.
--
--  1. record_credit_purchase: purchase row + credit grant in ONE transaction
--     (stripe-webhook used two unchecked steps and could lose paid credits).
--  2. check_source_rate_limit: per-IP limit scoped to one request_logs source
--     (report-profile uses it; the generic one would count profile views).
--  3. check_rate_limit / check_anon_daily_limit now count fresh fetches only:
--     cached views are free and were pushing visitors into the limits.
--  4. SET search_path = public on advisor-flagged SECURITY DEFINER functions;
--     rate-limit RPCs are service-role only.
--  5. Dead functions dropped (claim_monthly_credit, clean_expired_scholar_cache).
--  6. profile_views: the open INSERT policy let anyone write arbitrary rows and
--     push any string into trending_profiles; rows are now shape- and size-checked.
--     (The full fix is a server-side insert through an edge function.)
--  7. orcid_signin_states: server-issued OAuth state for plain ORCID sign-in
--     (login CSRF); the link flow's orcid_link_intents is documented alongside.

-- 1. Atomic purchase recording -------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_credit_purchase(
  p_session_id text,
  p_user_id uuid,
  p_pack text,
  p_credits integer,
  p_amount_cents integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_session_id IS NULL OR p_session_id = '' OR p_user_id IS NULL OR p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'record_credit_purchase: invalid arguments';
  END IF;

  -- stripe_session_id is UNIQUE: a second delivery of the same session inserts
  -- nothing and must not credit again.
  INSERT INTO public.credit_purchases (user_id, stripe_session_id, pack, credits, amount_cents)
  VALUES (p_user_id, p_session_id, p_pack, p_credits, COALESCE(p_amount_cents, 0))
  ON CONFLICT (stripe_session_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Same statement as increment_credits, inline so both writes share this
  -- transaction: any failure rolls the purchase row back too and the webhook
  -- returns 500 for Stripe to retry.
  UPDATE public.user_credits
  SET credits_remaining = credits_remaining + p_credits,
      total_purchased = total_purchased + p_credits
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    INSERT INTO public.user_credits (user_id, credits_remaining, total_purchased)
    VALUES (p_user_id, p_credits, p_credits);
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_credit_purchase(text, uuid, text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_credit_purchase(text, uuid, text, integer, integer) TO service_role;

-- 2. Source-scoped per-IP rate limit -----------------------------------------
CREATE OR REPLACE FUNCTION public.check_source_rate_limit(
  p_ip text,
  p_source text,
  p_limit integer,
  p_window_seconds integer DEFAULT 3600
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  SELECT COUNT(*)
  INTO recent_count
  FROM public.request_logs
  WHERE ip = p_ip
    AND source = p_source
    AND created_at > now() - (p_window_seconds || ' seconds')::interval;

  RETURN recent_count < p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_source_rate_limit(text, text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_source_rate_limit(text, text, integer, integer) TO service_role;

-- 3. Hourly profile limit counts fresh fetches only ---------------------------
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_ip text,
  p_limit integer,
  p_window_seconds integer DEFAULT 3600
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  -- Cache hits ('cache'), searches and reports have their own accounting;
  -- this guards the paid SerpAPI / scraping path.
  SELECT COUNT(*)
  INTO recent_count
  FROM public.request_logs
  WHERE ip = p_ip
    AND source IN ('serpapi', 'scraper')
    AND created_at > now() - (p_window_seconds || ' seconds')::interval;

  RETURN recent_count < p_limit;
END;
$$;

-- Same for the anonymous daily limit: it sits after the cache lookup now, so
-- cached views are free and unlimited; it guards fresh fetches only.
CREATE OR REPLACE FUNCTION public.check_anon_daily_limit(p_ip text, p_limit integer DEFAULT 5)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  SELECT COUNT(*)
  INTO recent_count
  FROM public.request_logs
  WHERE ip = p_ip
    AND user_id IS NULL
    AND source IN ('serpapi', 'scraper')
    AND created_at > now() - interval '24 hours';

  RETURN recent_count < p_limit;
END;
$$;

-- 4. search_path + execute grants ----------------------------------------------
DO $$
DECLARE
  sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.update_updated_at()',
    'public.check_rate_limit(text,integer,integer)',
    'public.trending_profiles(integer,integer)',
    'public.check_search_rate_limit(text,integer)',
    'public.check_anon_daily_limit(text,integer)',
    'public.monthly_lookup_allowance()',
    'public.increment_credits(uuid,integer)'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public', sig);
    END IF;
  END LOOP;

  -- Rate-limit checks are called by edge functions with the service role only;
  -- a browser must not be able to probe or spoof them with an arbitrary IP.
  FOREACH sig IN ARRAY ARRAY[
    'public.check_rate_limit(text,integer,integer)',
    'public.check_search_rate_limit(text,integer)',
    'public.check_anon_daily_limit(text,integer)'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', sig);
    END IF;
  END LOOP;
END;
$$;

-- 5. Dead functions ----------------------------------------------------------
DROP FUNCTION IF EXISTS public.claim_monthly_credit(uuid);
DROP FUNCTION IF EXISTS public.clean_expired_scholar_cache();

-- 6. profile_views insert policy ------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.profile_views') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Anyone can insert profile_views" ON public.profile_views;
    DROP POLICY IF EXISTS "Plausible profile views only" ON public.profile_views;
    CREATE POLICY "Plausible profile views only" ON public.profile_views
      FOR INSERT TO anon, authenticated
      WITH CHECK (
        scholar_id ~ '^[A-Za-z0-9_-]{12}$'
        AND (author_name IS NULL OR length(author_name) <= 200)
        AND (affiliation IS NULL OR length(affiliation) <= 300)
        AND (viewed_at IS NULL OR viewed_at BETWEEN now() - interval '1 hour' AND now() + interval '5 minutes')
      );

    -- Per-row size cap at the table level too (NOT VALID: existing rows are left alone).
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profile_views_row_size_cap') THEN
      ALTER TABLE public.profile_views
        ADD CONSTRAINT profile_views_row_size_cap CHECK (
          length(scholar_id) <= 64
          AND COALESCE(length(author_name), 0) <= 200
          AND COALESCE(length(affiliation), 0) <= 300
        ) NOT VALID;
    END IF;
  END IF;
END;
$$;

-- 7. ORCID OAuth state tables ---------------------------------------------------
-- Link flow (orcid-link-start / orcid-callback). Created out of band before;
-- declared here so a fresh database has it.
CREATE TABLE IF NOT EXISTS public.orcid_link_intents (
  state_hash text PRIMARY KEY,
  binding_hash text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.orcid_link_intents ENABLE ROW LEVEL SECURITY;

-- Plain sign-in flow (orcid-signin-start / orcid-callback): the state is
-- issued server-side, bound to an HttpOnly cookie, single use, short TTL. Only
-- hashes are stored. No policies: service role only.
CREATE TABLE IF NOT EXISTS public.orcid_signin_states (
  state_hash text PRIMARY KEY,
  binding_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orcid_signin_states_expires ON public.orcid_signin_states (expires_at);
ALTER TABLE public.orcid_signin_states ENABLE ROW LEVEL SECURITY;
