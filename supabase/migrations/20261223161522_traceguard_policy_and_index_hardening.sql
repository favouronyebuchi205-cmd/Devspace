-- Consolidate TraceGuard RLS policies and index all new foreign keys.
drop policy if exists "device owners manage their devices" on public.traceguard_devices;
drop policy if exists "shared recipients can read devices" on public.traceguard_devices;
create policy "owners and accepted recipients read devices" on public.traceguard_devices
for select to authenticated using (
  (select auth.uid()) = owner_id
  or exists (
    select 1 from public.traceguard_device_shares s
    where s.device_id = traceguard_devices.id
      and s.recipient_user_id = (select auth.uid())
      and s.status = 'accepted' and s.expires_at > now()
  )
);
create policy "owners insert devices" on public.traceguard_devices
for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "owners update devices" on public.traceguard_devices
for update to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "owners delete devices" on public.traceguard_devices
for delete to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "owners and invitees read device shares" on public.traceguard_device_shares;
create policy "owners and invitees read device shares" on public.traceguard_device_shares
for select to authenticated using (
  (select auth.uid()) = owner_id
  or (lower(recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email','')) and status in ('pending','accepted'))
);
drop policy if exists "owners revoke shares" on public.traceguard_device_shares;
drop policy if exists "invitees accept their own shares" on public.traceguard_device_shares;
create policy "owners revoke or invitees accept shares" on public.traceguard_device_shares
for update to authenticated
using (
  (select auth.uid()) = owner_id
  or (lower(recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email','')) and status = 'pending' and expires_at > now())
)
with check (
  (select auth.uid()) = owner_id
  or (
    lower(recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email',''))
    and status = 'accepted'
    and recipient_user_id = (select auth.uid())
    and accepted_at is not null
  )
);
create index if not exists traceguard_shares_owner_idx on public.traceguard_device_shares(owner_id);
create index if not exists traceguard_shares_recipient_user_idx on public.traceguard_device_shares(recipient_user_id);
create index if not exists traceguard_locations_owner_idx on public.traceguard_locations(owner_id);
create index if not exists traceguard_cases_device_idx on public.traceguard_recovery_cases(device_id);
create index if not exists traceguard_audit_device_idx on public.traceguard_audit_events(device_id);
