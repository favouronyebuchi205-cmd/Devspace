-- Durable per-user sandbox job, artifact, notification and promotion queues.
-- Capability requests are created by the earlier sabi_capability_request_queue migration.
create table if not exists public.sabi_sandbox_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  capability_request_id uuid references public.sabi_capability_requests(id) on delete set null,
  workspace_id uuid references public.sabi_sandbox_workspaces(id) on delete set null,
  job_type text not null default 'build_feature' check (job_type in ('build_feature','test_feature','preview_project','security_scan')),
  status text not null default 'queued' check (status in ('queued','claimed','building','testing','ready','failed','cancelled')),
  instructions jsonb not null default '{}'::jsonb check (jsonb_typeof(instructions) = 'object'),
  runner_id text,
  lease_expires_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  logs text not null default '' check (char_length(logs) <= 100000),
  result jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists sabi_sandbox_jobs_queue_idx on public.sabi_sandbox_jobs(status,created_at);
create index if not exists sabi_sandbox_jobs_user_idx on public.sabi_sandbox_jobs(user_id,created_at desc);

create table if not exists public.sabi_sandbox_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.sabi_sandbox_jobs(id) on delete cascade,
  workspace_id uuid references public.sabi_sandbox_workspaces(id) on delete cascade,
  artifact_type text not null check (artifact_type in ('source_bundle','preview','test_report','build_log','screenshot')),
  storage_path text not null check (char_length(storage_path) between 1 and 1024),
  content_type text not null default 'application/octet-stream',
  checksum_sha256 text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists sabi_sandbox_artifacts_user_idx on public.sabi_sandbox_artifacts(user_id,created_at desc);

create table if not exists public.sabi_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('capability_queued','build_started','feature_ready','build_failed','feature_disabled','promotion_requested','promotion_approved','security_alert','system')),
  title text not null check (char_length(title) between 1 and 180),
  body text not null default '' check (char_length(body) <= 2000),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sabi_notifications_unread_idx on public.sabi_notifications(user_id,created_at desc) where read_at is null;

create table if not exists public.sabi_promotion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  capability_request_id uuid not null references public.sabi_capability_requests(id) on delete cascade,
  artifact_id uuid references public.sabi_sandbox_artifacts(id) on delete set null,
  status text not null default 'requested' check (status in ('requested','approved','rejected','deployed','cancelled')),
  user_approved_at timestamptz,
  reviewer_note text not null default '' check (char_length(reviewer_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sabi_promotion_requests_user_idx on public.sabi_promotion_requests(user_id,status,created_at desc);

alter table public.sabi_sandbox_jobs enable row level security;
alter table public.sabi_sandbox_artifacts enable row level security;
alter table public.sabi_notifications enable row level security;
alter table public.sabi_promotion_requests enable row level security;

drop policy if exists "SABI users view own sandbox jobs" on public.sabi_sandbox_jobs;
create policy "SABI users view own sandbox jobs" on public.sabi_sandbox_jobs
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "SABI users create own sandbox jobs" on public.sabi_sandbox_jobs;
create policy "SABI users create own sandbox jobs" on public.sabi_sandbox_jobs
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "SABI users view own sandbox artifacts" on public.sabi_sandbox_artifacts;
create policy "SABI users view own sandbox artifacts" on public.sabi_sandbox_artifacts
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "SABI users manage own notifications" on public.sabi_notifications;
create policy "SABI users manage own notifications" on public.sabi_notifications
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "SABI users manage own promotion requests" on public.sabi_promotion_requests;
create policy "SABI users manage own promotion requests" on public.sabi_promotion_requests
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert on public.sabi_sandbox_jobs to authenticated;
grant select on public.sabi_sandbox_artifacts to authenticated;
grant select, insert, update, delete on public.sabi_notifications to authenticated;
grant select, insert, update, delete on public.sabi_promotion_requests to authenticated;
