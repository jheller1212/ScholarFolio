-- One co-author, two bylines: field 'co_author_alias',
-- value {"name": "<byline>", "same_as": "<byline to use>"}. Admin-entered.
alter table public.profile_overrides
  drop constraint if exists profile_overrides_field_check;

alter table public.profile_overrides
  add constraint profile_overrides_field_check
  check (field = any (array[
    'affiliation', 'title', 'display_name', 'hide_work', 'pronouns', 'self_name', 'co_author_alias'
  ]::text[]));

-- Read-only, so callers may use GET (the share-image function does).
alter function public.get_profile_overrides(text) stable;
