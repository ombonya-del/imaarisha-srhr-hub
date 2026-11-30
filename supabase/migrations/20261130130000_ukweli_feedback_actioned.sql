-- UkweliSRHR feedback: record what the dev team did about it.
-- Adds a third status, 'actioned', with a short note of what changed and when,
-- so the feedback report can show "what we changed" alongside what was said.
-- Run in the Supabase SQL editor. Safe to run more than once.

alter table public.ukweli_feedback add column if not exists action_note text;
alter table public.ukweli_feedback add column if not exists actioned_at timestamptz;

alter table public.ukweli_feedback drop constraint if exists ukweli_feedback_status_check;
alter table public.ukweli_feedback add constraint ukweli_feedback_status_check
  check (status in ('new', 'read', 'actioned'));
