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
