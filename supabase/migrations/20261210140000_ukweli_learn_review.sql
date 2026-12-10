-- Learn (Dec 2026): Imara TV videos now go through a review queue, in EN/SW/Sheng,
-- and the cards the old keyword filter got wrong are fixed.

-- 1. Review bookkeeping (same pattern as Myths and Catch the Latest) ─────────
alter table public.ukweli_learn add column if not exists group_key   text;   -- EN/SW/Sheng versions of one video
alter table public.ukweli_learn add column if not exists auto_status text;   -- null = live/hand-made | pending | approved | skipped
alter table public.ukweli_learn add column if not exists auto_note   text;   -- what the AI noticed / what to check
create index if not exists ukweli_learn_auto_idx on public.ukweli_learn (auto_status) where auto_status = 'pending';

-- Unreviewed drafts stay out of the public API (the app already shows active rows only).
drop policy if exists ukweli_learn_read on public.ukweli_learn;
create policy ukweli_learn_read on public.ukweli_learn for select using (active = true or public.is_admin());

-- 2. Fix the auto-added cards ───────────────────────────────────────────────
-- " sti" (for STIs) matched the word "still", which filed the break-up video under
-- HIV and let a film trailer in. Titles were copied from YouTube as-is.
update public.ukweli_learn set title = 'Can you break up and still be friends?', topic = 'consent' where ext_id = 'imara-LsATg_vjEqk';
update public.ukweli_learn set title = 'Sexual assault, consent and harassment'                      where ext_id = 'imara-f4au8Cnp4oE';
update public.ukweli_learn set title = 'Effects of FGM',                         topic = 'gbv'     where ext_id = 'imara-0xc9JEBjojg';
update public.ukweli_learn set title = 'Sex trafficking: what is it?',           topic = 'gbv'     where ext_id = 'imara-6Q2-f_c812E';
update public.ukweli_learn set title = 'What is sexual assault?'                                     where ext_id = 'imara-YV8MxQqimHo';
update public.ukweli_learn set title = 'Condoms'                                                     where ext_id = 'imara-2Zd62vcN9mg';
update public.ukweli_learn set title = 'Would you stay in this relationship?'                        where ext_id = 'imara-_lJXIl30UF0';
update public.ukweli_learn set title = 'Parents, talk to your teenage kids'                          where ext_id = 'imara-tb9090JNpb8';

-- Probably not SRHR content: hide it and put it in the Learn review queue so an
-- admin can watch it and approve or reject.
update public.ukweli_learn
   set active = false, auto_status = 'pending', group_key = ext_id,
       auto_note = 'Added by the old keyword filter because "STILL" contains "sti". Looks like a film trailer — watch it, then approve or reject.'
 where ext_id = 'imara--80iaHjl8d4';
