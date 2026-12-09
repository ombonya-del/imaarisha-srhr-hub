-- ============================================================================
-- ImaarishaSRHR — the two field guides + trainings log
--   • guide_events: anonymous self-learning progress in
--       'orgs'      Changing the SRHR Conversation — A Field Guide for SRHR Orgs
--       'community' What is SRHR? / SRHR Ni Nini? / SRHR Ni?  (inside UkweliSRHR)
--   • campaign_trainings: trainings run with the orgs guide (hub partners and
--     any other organisation), counted as men / women (18+) and boys / girls (<18).
-- No names of learners or participants are stored anywhere.
-- ============================================================================

-- ── 1. Guide events (written only through log_guide_event) ───────────────────
create table if not exists public.guide_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  guide      text not null check (guide in ('orgs','community')),
  visitor    text not null,          -- random id on the device, renewed monthly
  session    text,
  event      text not null check (event in ('open','module','tool','complete','doc','download','lang')),
  module     smallint check (module between 1 and 8),
  item       text,
  lang       text,
  county     text,
  ref        text,                   -- partner link (?ref=)
  device     text
);
create index if not exists guide_events_time_idx on public.guide_events (created_at);
create index if not exists guide_events_guide_idx on public.guide_events (guide, event);
alter table public.guide_events enable row level security;   -- no policies: no direct access

create or replace function public.log_guide_event(events jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e jsonb;
begin
  if events is null or jsonb_typeof(events) <> 'array' or jsonb_array_length(events) > 40 then return; end if;
  for e in select value from jsonb_array_elements(events) loop
    continue when jsonb_typeof(e) <> 'object';
    continue when coalesce(e->>'guide','') not in ('orgs','community');
    continue when coalesce(e->>'event','') not in ('open','module','tool','complete','doc','download','lang');
    continue when length(coalesce(e->>'visitor','')) not between 8 and 40;
    insert into public.guide_events (guide, visitor, session, event, module, item, lang, county, ref, device)
    values (e->>'guide', left(e->>'visitor',40), left(e->>'session',40), e->>'event',
            case when (e->>'module') ~ '^[1-8]$' then (e->>'module')::smallint end,
            left(e->>'item',60), left(e->>'lang',8), left(e->>'county',40),
            nullif(lower(left(regexp_replace(coalesce(e->>'ref',''),'[^a-zA-Z0-9_-]','','g'),40)),''),
            left(e->>'device',10));
  end loop;
end $$;
revoke all on function public.log_guide_event(jsonb) from public;
grant execute on function public.log_guide_event(jsonb) to anon, authenticated;

-- Staff report for one guide and a date range
create or replace function public.guide_report(p_guide text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t0 timestamptz := p_from::timestamptz; t1 timestamptz := (p_to + 1)::timestamptz; r jsonb;
begin
  if not public.campaign_is_staff() then raise exception 'Staff only'; end if;
  with ev as (select * from public.guide_events where guide = p_guide and created_at >= t0 and created_at < t1),
  per as (   -- one row per learner: tools explored, completed, county, ref
    select visitor,
           count(distinct module) filter (where event = 'tool') as tools,
           bool_or(event = 'complete') as completed,
           bool_or(event = 'module') as started,
           max(county) filter (where county is not null) as county,
           max(ref) filter (where ref is not null) as ref,
           mode() within group (order by lang) as lang
    from ev group by visitor)
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'totals', jsonb_build_object(
      'visitors',  (select count(*) from per),
      'started',   (select count(*) from per where started),
      'explored_1',(select count(*) from per where tools >= 1),
      'halfway',   (select count(*) from per where tools >= 4),
      'completed', (select count(*) from per where completed or tools >= 8),
      'downloads', (select count(*) from ev where event = 'download'),
      'docs_read', (select count(*) from ev where event = 'doc')),
    'modules', coalesce((select jsonb_agg(jsonb_build_object('module', m, 'opened', o, 'tool_done', t) order by m) from (
        select g as m,
               (select count(distinct visitor) from ev where event='module' and module=g) o,
               (select count(distinct visitor) from ev where event='tool' and module=g) t
        from generate_series(1,8) g) x), '[]'),
    'counties', coalesce((select jsonb_agg(jsonb_build_object('county', c, 'learners', n, 'completed', k) order by n desc) from (
        select coalesce(county,'Not given') c, count(*) n, count(*) filter (where completed or tools>=8) k from per group by 1) x), '[]'),
    'refs', coalesce((select jsonb_agg(jsonb_build_object('ref', f, 'learners', n, 'completed', k) order by n desc) from (
        select coalesce(ref,'(direct)') f, count(*) n, count(*) filter (where completed or tools>=8) k from per group by 1) x), '[]'),
    'languages', coalesce((select jsonb_agg(jsonb_build_object('lang', l, 'learners', n) order by n desc) from (
        select coalesce(lang,'?') l, count(*) n from per group by 1) x), '[]'),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'learners', n) order by d) from (
        select created_at::date d, count(distinct visitor) n from ev group by 1) x), '[]')
  ) into r;
  return r;
end $$;
revoke all on function public.guide_report(text, date, date) from public;
grant execute on function public.guide_report(text, date, date) to authenticated;

-- ── 2. Trainings log ──────────────────────────────────────────────────────────
create table if not exists public.campaign_trainings (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  training_type  text not null check (training_type in ('tot','facilitator_session','community_session','other')),
  title          text,
  start_date     date not null,
  end_date       date,
  county         text not null,
  location       text,
  org_name       text not null,
  voice_id       uuid references public.campaign_voices(id) on delete set null,
  modules        smallint[] not null default '{}',
  men            int not null default 0 check (men >= 0),
  women          int not null default 0 check (women >= 0),
  boys           int not null default 0 check (boys >= 0),     -- under 18
  girls          int not null default 0 check (girls >= 0),    -- under 18
  new_tots       int not null default 0 check (new_tots >= 0), -- people certified as trainers
  reporter_name  text,
  reporter_email text,
  notes          text,
  source         text not null default 'guide' check (source in ('guide','hub','admin')),
  reported_by    uuid references auth.users(id),
  status         text not null default 'submitted' check (status in ('submitted','verified','rejected')),
  review_note    text,
  verified_by    uuid references auth.users(id),
  verified_at    timestamptz,
  constraint campaign_trainings_dates check (end_date is null or end_date >= start_date),
  constraint campaign_trainings_people check (men + women + boys + girls between 1 and 5000)
);
create index if not exists campaign_trainings_date_idx on public.campaign_trainings (start_date);
alter table public.campaign_trainings enable row level security;

drop policy if exists staff_all on public.campaign_trainings;
create policy staff_all on public.campaign_trainings for all to authenticated
  using (public.campaign_is_staff()) with check (public.campaign_is_staff());
drop policy if exists own_read on public.campaign_trainings;
create policy own_read on public.campaign_trainings for select to authenticated using (reported_by = auth.uid());

-- One way in for everyone (hub members and organisations without a hub login)
create or replace function public.submit_training(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_voice uuid; v_mods smallint[];
begin
  if coalesce(p->>'website','') <> '' then return null; end if;              -- honeypot
  if coalesce(trim(p->>'org_name'),'') = '' or coalesce(trim(p->>'county'),'') = '' then
    raise exception 'Organisation and county are required'; end if;
  if (p->>'start_date')::date > current_date + 1 then raise exception 'The training date is in the future'; end if;
  if (p->>'start_date')::date < date '2026-01-01' then raise exception 'Please check the training date'; end if;
  select array_agg(distinct x::smallint) into v_mods
    from jsonb_array_elements_text(coalesce(p->'modules','[]'::jsonb)) x where x ~ '^[1-8]$';
  select id into v_voice from public.campaign_voices where contact_user_id = auth.uid() limit 1;
  insert into public.campaign_trainings (training_type, title, start_date, end_date, county, location, org_name, voice_id,
         modules, men, women, boys, girls, new_tots, reporter_name, reporter_email, notes, source, reported_by)
  values (coalesce(nullif(p->>'training_type',''),'other'), left(p->>'title',140), (p->>'start_date')::date,
          nullif(p->>'end_date','')::date, left(trim(p->>'county'),40), left(p->>'location',140), left(trim(p->>'org_name'),140), v_voice,
          coalesce(v_mods,'{}'), coalesce((p->>'men')::int,0), coalesce((p->>'women')::int,0),
          coalesce((p->>'boys')::int,0), coalesce((p->>'girls')::int,0), coalesce((p->>'new_tots')::int,0),
          left(p->>'reporter_name',100), left(p->>'reporter_email',140), left(p->>'notes',1000),
          case when auth.uid() is null then 'guide' else coalesce(nullif(p->>'source',''),'hub') end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.submit_training(jsonb) from public;
grant execute on function public.submit_training(jsonb) to anon, authenticated;

-- Verified trainings only
create or replace view public.campaign_kpi_trainings with (security_invoker = true) as
select count(*)                                                     as trainings,
       count(*) filter (where training_type = 'tot')                as tot_trainings,
       count(*) filter (where training_type = 'facilitator_session') as facilitator_sessions,
       count(*) filter (where training_type = 'community_session')  as community_sessions,
       coalesce(sum(men),0) as men, coalesce(sum(women),0) as women,
       coalesce(sum(boys),0) as boys, coalesce(sum(girls),0) as girls,
       coalesce(sum(men + women + boys + girls),0)                 as participants,
       coalesce(sum(new_tots),0)                                    as new_tots,
       count(distinct county)                                       as counties,
       count(distinct lower(org_name))                              as organisations,
       (select count(*) from public.campaign_trainings where status = 'submitted') as awaiting_review
from public.campaign_trainings where status = 'verified';

create or replace view public.campaign_kpi_trainings_county with (security_invoker = true) as
select county, count(*) as trainings,
       sum(men) men, sum(women) women, sum(boys) boys, sum(girls) girls,
       sum(men + women + boys + girls) participants, sum(new_tots) new_tots
from public.campaign_trainings where status = 'verified'
group by county order by participants desc;

-- Headline numbers for the public pulse (now including trainings)
create or replace function public.campaign_public_pulse()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'people_engaged',   (select interactions_estimate from public.campaign_kpi_interactions),
    'impressions',      (select coalesce(sum(impressions),0) from public.campaign_channel_metrics where verified),
    'active_voices',    (select count(*) from public.campaign_voices where onboarding_stage = 'active'
                           and voice_type not in ('partner_org','radio_station','internal')),
    'myths_countered',  (select count(*) from public.campaign_surges where status in ('amplified','closed')),
    'resources_public', (select count(*) from public.campaign_assets where visibility = 'public'),
    'people_trained',   (select coalesce(sum(men+women+boys+girls),0) from public.campaign_trainings where status = 'verified'),
    'trainings',        (select count(*) from public.campaign_trainings where status = 'verified'),
    'updated_at',       now());
$$;

-- ── 3. The two guides in the campaign Library ───────────────────────────────
update public.campaign_assets
   set title = 'Changing the SRHR Conversation — A Field Guide for SRHR Orgs',
       url = 'https://hub.imaarishasrhr.org/field-guide/', host = 'web',
       review_status = 'approved', visibility = 'public'      -- the guide is already live and public
 where slug = 'field-guide';

insert into public.campaign_assets (slug, kind, title, summary, language, audiences, audience_facing, host, url, review_status, visibility)
values ('what-is-srhr', 'other', 'What is SRHR? · SRHR Ni Nini? · SRHR Ni?',
        'The community guide: eight short, self-paced modules built around the Achieng family, inside UkweliSRHR.',
        'multi', array['youth','mothers','men'], 'public', 'web', 'https://ukweli.imaarishasrhr.org/talk/', 'approved', 'public')
on conflict (slug) do nothing;
