-- ════════════════════════════════════════════════════════════════════════════
-- UkweliSRHR — real voice notes on Uliza (Dec 2026)
--   Young people can record a voice note instead of (or as well as) typing.
--   The audio goes to a PRIVATE bucket only admins can open; the uliza-transcribe
--   function turns it into text for the desk and the AI draft.
--
--   What happens to the audio depends on what the asker chose:
--     answer_only    → deleted when the question is answered or hidden
--     podcast_read   → deleted when answered; the question (text) may be read out
--                      on Imaarisha Conversations
--     podcast_voice  → asker said they are 18+; the clip is kept for the podcast
--                      mailbag (voice altered before broadcast) until an admin
--                      deletes it there
--
-- Run AFTER 20261124140000_podcast_mailbag.sql. Safe to re-run.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Question columns ─────────────────────────────────────────────────────
alter table public.uliza_questions add column if not exists voice_path       text;
alter table public.uliza_questions add column if not exists voice_seconds    int;
alter table public.uliza_questions add column if not exists voice_transcript text;
alter table public.uliza_questions add column if not exists voice_consent    text;

alter table public.uliza_questions drop constraint if exists uliza_questions_voice_consent_chk;
alter table public.uliza_questions add constraint uliza_questions_voice_consent_chk
  check (voice_consent is null or voice_consent in ('answer_only','podcast_read','podcast_voice'));

-- ── 2. Private audio bucket ─────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uliza-voice', 'uliza-voice', false, 6291456,
        array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/aac','audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = 6291456,
  allowed_mime_types = array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/aac','audio/x-m4a'];

-- Anyone may upload into q/ (they can't list, read, overwrite or delete).
drop policy if exists "uliza-voice upload (public)" on storage.objects;
create policy "uliza-voice upload (public)" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'uliza-voice' and (storage.foldername(name))[1] = 'q');
-- Only admins may listen or delete.
drop policy if exists "uliza-voice admin read" on storage.objects;
create policy "uliza-voice admin read" on storage.objects
  for select using (bucket_id = 'uliza-voice' and public.is_admin());
drop policy if exists "uliza-voice admin delete" on storage.objects;
create policy "uliza-voice admin delete" on storage.objects
  for delete using (bucket_id = 'uliza-voice' and public.is_admin());

-- ── 3. Mailbag carries the clip and the asker's choice ──────────────────────
alter table public.podcast_mailbag add column if not exists voice_path    text;
alter table public.podcast_mailbag add column if not exists voice_consent text;
create index if not exists podcast_mailbag_source_q_idx on public.podcast_mailbag (source_question_id);
