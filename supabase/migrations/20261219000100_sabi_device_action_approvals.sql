-- User-owned approval queue and minimal audit history for device actions.
create table if not exists public.sabi_device_action_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  capability text not null check (capability in ('open_settings','open_app','dial_number','call_contact','compose_message','start_screen_share','stop_screen_share','create_reminder')),
  title text not null check (char_length(title) between 1 and 180),
  details jsonb not null default '{}'::jsonb,
  risk_level text not null check (risk_level in ('low','medium','high','critical')),
  status text not null default 'pending' check (status in ('pending','approved','denied','executed','failed','cancelled','expired')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  result_summary text
);

create index if not exists sabi_device_action_user_status_idx
  on public.sabi_device_action_requests(user_id, status, requested_at desc);

alter table public.sabi_device_action_requests enable row level security;

drop policy if exists "SABI users manage own device action requests" on public.sabi_device_action_requests;
create policy "SABI users manage own device action requests"
  on public.sabi_device_action_requests for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.sabi_device_action_requests to authenticated;
