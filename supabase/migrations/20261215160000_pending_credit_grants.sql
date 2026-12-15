-- Credits reserved for an email before that person has an account; applied
-- once when they sign up. Only the service role / SQL can read or write it.
-- (Applied to production on 2026-12-15. Grants themselves are data, not
-- migrations: insert into pending_credit_grants via SQL.)
CREATE TABLE IF NOT EXISTS public.pending_credit_grants (
  email text PRIMARY KEY CHECK (email = lower(email)),
  credits integer NOT NULL CHECK (credits > 0 AND credits <= 1000),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pending_credit_grants ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  granted integer := 0;
BEGIN
  DELETE FROM public.pending_credit_grants
   WHERE email = lower(NEW.email)
  RETURNING credits INTO granted;
  INSERT INTO public.user_credits (user_id, credits_remaining, total_purchased)
  VALUES (NEW.id, coalesce(granted, 0), 0)
  ON CONFLICT (user_id) DO UPDATE
    SET credits_remaining = public.user_credits.credits_remaining + coalesce(granted, 0);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_user failed for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;
