-- Private, per-user capability inbox shared between SABI devices and future sandbox workers.
create table if not exists public.sabi_capability_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  capability_key text not null check (char_length(capability_key) between 1 and 120),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  example_request text not null default '' check (char_length(example_request) <= 2000),
  status text not null default 'queued' check (status in ('queued','building','ready','declined','disabled','promotion_requested','promoted','failed')),
  sandbox_feature_id uuid,
  user_feedback text not null default '' check (char_length(user_feedback) <= 2000),
  worker_status text not null default 'not_connected' check (worker_status in ('not_connected','waiting','claimed','running','completed','failed','cancelled')),
  worker_job_id text,
  result_summary text,
  notification_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sabi_capability_requests_user_updated
  on public.sabi_capability_requests(user_id, updated_at desc);
create unique index if not exists sabi_capability_requests_active_dedupe
  on public.sabi_capability_requests(user_id, capability_key)
  where status in ('queued','building','ready','promotion_requested');
alter table public.sabi_capability_requests enable row level security;
grant select, insert, update, delete on public.sabi_capability_requests to authenticated;
drop policy if exists "Users read own capability requests" on public.sabi_capability_requests;
create policy "Users read own capability requests" on public.sabi_capability_requests
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users create own capability requests" on public.sabi_capability_requests;
create policy "Users create own capability requests" on public.sabi_capability_requests
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own capability requests" on public.sabi_capability_requests;
create policy "Users update own capability requests" on public.sabi_capability_requests
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own capability requests" on public.sabi_capability_requests;
create policy "Users delete own capability requests" on public.sabi_capability_requests
  for delete to authenticated using ((select auth.uid()) = user_id);
create or replace function public.touch_sabi_capability_request_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists sabi_capability_requests_touch_updated_at on public.sabi_capability_requests;
create trigger sabi_capability_requests_touch_updated_at
  before update on public.sabi_capability_requests
  for each row execute function public.touch_sabi_capability_request_updated_at();
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sabi_capability_requests'
  ) then
    alter publication supabase_realtime add table public.sabi_capability_requests;
  end if;
end $$;
