-- Automatic feed for Ukweli's Myths cards and "Catch the Latest" (Dec 2026).
--
-- The ukweli-feed edge function reads what the Radar picked up, picks the items
-- that deserve a myth card or a Catch the Latest entry, and writes DRAFTS in
-- English, Kiswahili and Sheng. Drafts are hidden (active = false) until an
-- admin approves them in the hub: the AI never publishes to young people.

-- 1. Draft bookkeeping on both content tables ───────────────────────────────
alter table public.ukweli_cards   add column if not exists group_key   text;          -- EN/SW/Sheng versions of one myth
alter table public.ukweli_cards   add column if not exists auto_status text;          -- null = hand-made | pending | approved
alter table public.ukweli_cards   add column if not exists auto_source jsonb;         -- [{radar_id,title,url}]
alter table public.ukweli_cards   add column if not exists auto_note   text;          -- why the feed picked it / what to check

alter table public.ukweli_updates add column if not exists auto_status text;
alter table public.ukweli_updates add column if not exists auto_source jsonb;
alter table public.ukweli_updates add column if not exists auto_note   text;

create index if not exists ukweli_cards_auto_idx   on public.ukweli_cards   (auto_status) where auto_status = 'pending';
create index if not exists ukweli_updates_auto_idx on public.ukweli_updates (auto_status) where auto_status = 'pending';

-- 2. Unpublished myth drafts must not be readable by the public API ─────────
--    (the youth app already filters active = true; this closes the API too).
drop policy if exists ukweli_read on public.ukweli_cards;
create policy ukweli_read on public.ukweli_cards for select using (active = true or public.is_admin());

-- 3. Which Radar items the feed has already looked at (never re-drafted) ─────
create table if not exists public.ukweli_feed_seen (
  radar_id  uuid primary key references public.radar_items(id) on delete cascade,
  outcome   text not null,             -- myth | latest | skip | duplicate
  reason    text,
  seen_at   timestamptz not null default now()
);
alter table public.ukweli_feed_seen enable row level security;
drop policy if exists ukweli_feed_seen_admin on public.ukweli_feed_seen;
create policy ukweli_feed_seen_admin on public.ukweli_feed_seen for select using (public.is_admin());

-- 4. Run log (also stops anyone from triggering paid AI runs back to back) ───
create table if not exists public.ukweli_feed_runs (
  id          bigserial primary key,
  ran_at      timestamptz not null default now(),
  considered  int not null default 0,
  myths       int not null default 0,
  latest      int not null default 0,
  error       text
);
alter table public.ukweli_feed_runs enable row level security;
drop policy if exists ukweli_feed_runs_admin on public.ukweli_feed_runs;
create policy ukweli_feed_runs_admin on public.ukweli_feed_runs for select using (public.is_admin());
