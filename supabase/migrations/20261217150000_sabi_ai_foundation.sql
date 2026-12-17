-- SABI AI foundation: additive tables only. Existing DevSpace builder tables are untouched.
create table if not exists public.sabi_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  execution_mode text not null default 'ask' check (execution_mode in ('local','cloud','hybrid','ask')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.sabi_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','tool')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.sabi_conversations(id, user_id) on delete cascade
);

create table if not exists public.sabi_memory_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  content text not null,
  category text not null default 'general',
  source text not null default 'user',
  is_pinned boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sabi_agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task text not null,
  status text not null default 'pending' check (status in ('pending','planning','awaiting_approval','running','completed','failed','cancelled')),
  plan jsonb not null default '[]'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.sabi_agent_approvals (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  action_name text not null,
  action_input jsonb not null default '{}'::jsonb,
  risk_level text not null check (risk_level in ('low','medium','high','critical')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (run_id, user_id) references public.sabi_agent_runs(id, user_id) on delete cascade
);

create table if not exists public.sabi_sandbox_workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  status text not null default 'created' check (status in ('created','active','archived')),
  device_label text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sabi_conversations_user_updated_idx on public.sabi_conversations(user_id, updated_at desc);
create index if not exists sabi_messages_conversation_created_idx on public.sabi_messages(conversation_id, created_at);
create index if not exists sabi_memory_user_updated_idx on public.sabi_memory_entries(user_id, updated_at desc);
create index if not exists sabi_agent_runs_user_created_idx on public.sabi_agent_runs(user_id, created_at desc);
create index if not exists sabi_agent_approvals_user_status_idx on public.sabi_agent_approvals(user_id, status, created_at desc);
create index if not exists sabi_sandbox_workspaces_user_created_idx on public.sabi_sandbox_workspaces(user_id, created_at desc);

alter table public.sabi_conversations enable row level security;
alter table public.sabi_messages enable row level security;
alter table public.sabi_memory_entries enable row level security;
alter table public.sabi_agent_runs enable row level security;
alter table public.sabi_agent_approvals enable row level security;
alter table public.sabi_sandbox_workspaces enable row level security;

create policy "SABI users manage their conversations" on public.sabi_conversations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "SABI users manage their messages" on public.sabi_messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "SABI users manage their memories" on public.sabi_memory_entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "SABI users manage their agent runs" on public.sabi_agent_runs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "SABI users manage their agent approvals" on public.sabi_agent_approvals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "SABI users manage their sandbox metadata" on public.sabi_sandbox_workspaces
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sabi_conversations, public.sabi_messages,
  public.sabi_memory_entries, public.sabi_agent_runs, public.sabi_agent_approvals,
  public.sabi_sandbox_workspaces to authenticated;
