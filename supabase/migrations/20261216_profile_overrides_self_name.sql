-- "This is me": let a verified owner mark co-author bylines as their own
-- name variants. Stored as field 'self_name', value {"name": "..."}.
alter table public.profile_overrides
  drop constraint if exists profile_overrides_field_check;

alter table public.profile_overrides
  add constraint profile_overrides_field_check
  check (field = any (array[
    'affiliation', 'title', 'display_name', 'hide_work', 'pronouns', 'self_name'
  ]::text[]));
