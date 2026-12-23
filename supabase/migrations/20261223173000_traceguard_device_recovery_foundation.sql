-- TraceGuard AI: consent-based device recovery foundation
create table if not exists public.traceguard_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_name text not null check (char_length(device_name) between 1 and 80),
  platform text not null check (platform in ('android','ios','web','other')),
  model text,
  status text not null default 'active' check (status in ('active','lost','paused','retired')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists traceguard_devices_owner_idx on public.traceguard_devices(owner_id, created_at desc);
create table if not exists public.traceguard_device_shares (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.traceguard_devices(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_email text not null,
  recipient_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint traceguard_share_not_owner check (recipient_user_id is null or recipient_user_id <> owner_id)
);
create index if not exists traceguard_shares_device_idx on public.traceguard_device_shares(device_id, status, expires_at);
create table if not exists public.traceguard_locations (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.traceguard_devices(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m is null or accuracy_m >= 0),
  source text not null default 'device_gps' check (source in ('device_gps','user_pin')),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists traceguard_locations_device_time_idx on public.traceguard_locations(device_id, captured_at desc);
create table if not exists public.traceguard_recovery_cases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.traceguard_devices(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  status text not null default 'open' check (status in ('open','in_progress','recovered','closed')),
  incident_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists traceguard_cases_owner_idx on public.traceguard_recovery_cases(owner_id, created_at desc);
create table if not exists public.traceguard_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.traceguard_devices(id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists traceguard_audit_actor_idx on public.traceguard_audit_events(actor_id, created_at desc);
alter table public.traceguard_devices enable row level security;
alter table public.traceguard_device_shares enable row level security;
alter table public.traceguard_locations enable row level security;
alter table public.traceguard_recovery_cases enable row level security;
alter table public.traceguard_audit_events enable row level security;
create policy "device owners manage their devices" on public.traceguard_devices for all to authenticated
using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owners and invitees read device shares" on public.traceguard_device_shares for select to authenticated
using ((select auth.uid()) = owner_id or (lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email','')) and status in ('pending','accepted')));
create policy "owners create device shares" on public.traceguard_device_shares for insert to authenticated
with check ((select auth.uid()) = owner_id);
create policy "owners revoke shares" on public.traceguard_device_shares for update to authenticated
using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "invitees accept their own shares" on public.traceguard_device_shares for update to authenticated
using (lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email','')) and status = 'pending' and expires_at > now())
with check (lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email','')) and status = 'accepted');
create policy "owners and active invitees read locations" on public.traceguard_locations for select to authenticated
using ((select auth.uid()) = owner_id or exists (
  select 1 from public.traceguard_device_shares s
  where s.device_id = traceguard_locations.device_id and s.owner_id = traceguard_locations.owner_id
    and s.recipient_user_id = (select auth.uid()) and s.status = 'accepted' and s.expires_at > now()
));
create policy "device owners submit locations" on public.traceguard_locations for insert to authenticated
with check ((select auth.uid()) = owner_id and exists (
  select 1 from public.traceguard_devices d where d.id = device_id and d.owner_id = (select auth.uid())
));
create policy "owners manage recovery cases" on public.traceguard_recovery_cases for all to authenticated
using ((select auth.uid()) = owner_id and exists (
  select 1 from public.traceguard_devices d where d.id = device_id and d.owner_id = (select auth.uid())
)) with check ((select auth.uid()) = owner_id and exists (
  select 1 from public.traceguard_devices d where d.id = device_id and d.owner_id = (select auth.uid())
));
create policy "actors read their audit events" on public.traceguard_audit_events for select to authenticated
using ((select auth.uid()) = actor_id);
create policy "actors append their audit events" on public.traceguard_audit_events for insert to authenticated
with check ((select auth.uid()) = actor_id);
grant select, insert, update, delete on public.traceguard_devices to authenticated;
grant select, insert, update, delete on public.traceguard_device_shares to authenticated;
grant select, insert on public.traceguard_locations to authenticated;
grant select, insert, update, delete on public.traceguard_recovery_cases to authenticated;
grant select, insert on public.traceguard_audit_events to authenticated;
