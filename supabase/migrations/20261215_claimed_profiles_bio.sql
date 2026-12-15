-- Owner bios become editable after claiming (2026-12-15). Idempotent.
--
-- The bio on claimed_profiles is now shown on verified profiles ("In their own
-- words") and edited through the claim-profile edge function (action
-- "set-bio"), which re-checks the verified ORCID claim, strips control
-- characters and enforces the 1000-character limit with the service role.
--
--  1. Defence in depth for the limit: a CHECK on bio length. NOT VALID so it
--     never fails on legacy rows; new writes are checked.
--  2. Close the direct-write path documented as a follow-up in
--     supabase/claimed_profiles.sql. The browser no longer inserts or updates
--     claimed_profiles anywhere (claims and bio edits go through claim-profile),
--     so a client-side write could only bypass the server-side validation.
--     Public read access ("Anyone can view claimed profiles") is unchanged.

-- 1. Bio length -----------------------------------------------------------------
ALTER TABLE public.claimed_profiles
  DROP CONSTRAINT IF EXISTS claimed_profiles_bio_length;
ALTER TABLE public.claimed_profiles
  ADD CONSTRAINT claimed_profiles_bio_length
  CHECK (bio IS NULL OR char_length(bio) <= 1000) NOT VALID;

-- 2. No direct client writes ------------------------------------------------------
DROP POLICY IF EXISTS "Users can claim profiles" ON public.claimed_profiles;
DROP POLICY IF EXISTS "Users can update own claims" ON public.claimed_profiles;
