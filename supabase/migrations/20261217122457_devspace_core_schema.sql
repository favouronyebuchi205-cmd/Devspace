-- DEVSPACE core schema: shared project foundation for Code Studio, AI Studio and Visual App Builder.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  plan_key text not null default 'free' check (plan_key in ('free','pro','team')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  project_type text not null default 'web' check (project_type in ('web','mobile','api','other')),
  framework text not null default 'nextjs',
  status text not null default 'active' check (status in ('active','archived')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  path text not null check (char_length(path) between 1 and 1024),
  content text not null default '',
  language text not null default 'plaintext',
  is_directory boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, path)
);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null default 'New conversation',
  mode text not null default 'general' check (mode in ('general','code_generation','debugging','explanation','app_builder')),
  model_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('system','user','assistant','tool')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.builder_pages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null default 'Home',
  route text not null default '/',
  page_schema jsonb not null default '{"type":"page","children":[]}'::jsonb,
  viewport text not null default 'desktop' check (viewport in ('desktop','tablet','mobile')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, route)
);

create table public.builder_components (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  component_key text not null,
  props jsonb not null default '{}'::jsonb,
  source_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, component_key)
);

create table public.deployments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  provider text not null default 'pending',
  environment text not null default 'preview' check (environment in ('preview','production')),
  status text not null default 'queued' check (status in ('queued','building','ready','failed','cancelled')),
  deployment_url text,
  commit_ref text,
  build_logs text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  feature text not null check (feature in ('ai_request','code_execution','deployment','storage','other')),
  quantity numeric(14,4) not null default 1 check (quantity >= 0),
  unit text not null default 'request',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index projects_owner_updated_idx on public.projects (owner_id, updated_at desc);
create index project_files_project_idx on public.project_files (project_id);
create index ai_conversations_owner_updated_idx on public.ai_conversations (owner_id, updated_at desc);
create index ai_conversations_project_idx on public.ai_conversations (project_id);
create index ai_messages_conversation_created_idx on public.ai_messages (conversation_id, created_at);
create index builder_pages_project_sort_idx on public.builder_pages (project_id, sort_order);
create index builder_components_project_idx on public.builder_components (project_id);
create index deployments_project_created_idx on public.deployments (project_id, created_at desc);
create index usage_events_user_created_idx on public.usage_events (user_id, created_at desc);
create index usage_events_feature_created_idx on public.usage_events (feature, created_at desc);

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_files enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.builder_pages enable row level security;
alter table public.builder_components enable row level security;
alter table public.deployments enable row level security;
alter table public.usage_events enable row level security;

create policy "Users can view their own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "Users can create their own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "Users can update their own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "Owners can manage their projects" on public.projects for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "Owners can manage project files" on public.project_files for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "Owners can manage AI conversations" on public.ai_conversations for all to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id and (project_id is null or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))));

create policy "Owners can manage AI messages" on public.ai_messages for all to authenticated
using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.owner_id = (select auth.uid())))
with check (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.owner_id = (select auth.uid())));

create policy "Owners can manage builder pages" on public.builder_pages for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "Owners can manage builder components" on public.builder_components for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "Owners can view deployments" on public.deployments for select to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "Owners can create deployments" on public.deployments for insert to authenticated
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "Users can view their usage" on public.usage_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can record their usage" on public.usage_events for insert to authenticated with check ((select auth.uid()) = user_id and (project_id is null or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))));
