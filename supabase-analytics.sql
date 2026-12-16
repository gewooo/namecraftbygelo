create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('page_view', 'file_upload', 'workbook_download')),
  visitor_id text not null,
  session_id text not null,
  page_path text not null default '/',
  metadata jsonb not null default '{}'::jsonb,
  event_at timestamptz not null default timezone('utc', now())
);

create index if not exists analytics_events_event_at_idx
  on public.analytics_events (event_at desc);

create index if not exists analytics_events_event_type_idx
  on public.analytics_events (event_type);

create index if not exists analytics_events_visitor_id_idx
  on public.analytics_events (visitor_id);

alter table public.analytics_events enable row level security;

drop policy if exists "analytics anonymous insert" on public.analytics_events;
create policy "analytics anonymous insert"
  on public.analytics_events
  for insert
  to anon
  with check (true);

drop policy if exists "analytics authenticated read" on public.analytics_events;
create policy "analytics authenticated read"
  on public.analytics_events
  for select
  to authenticated
  using (true);

create table if not exists public.company_deployment_history (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (name = btrim(name) and length(name) between 1 and 200),
  name_key text generated always as (lower(btrim(name))) stored unique,
  created_at timestamptz not null default timezone('utc', now())
);

revoke all on table public.company_deployment_history from anon, PUBLIC;
grant select, insert on public.company_deployment_history to authenticated;

alter table public.company_deployment_history enable row level security;

drop policy if exists "company history shared read" on public.company_deployment_history;
drop policy if exists "company history authenticated read" on public.company_deployment_history;
create policy "company history authenticated read"
  on public.company_deployment_history
  for select
  to authenticated
  using (true);

drop policy if exists "company history shared insert" on public.company_deployment_history;
drop policy if exists "company history authenticated insert" on public.company_deployment_history;
create policy "company history authenticated insert"
  on public.company_deployment_history
  for insert
  to authenticated
  with check (true);

notify pgrst, 'reload schema';
