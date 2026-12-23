-- Allow an accepted recipient to read only the shared device's non-secret registry fields.
drop policy if exists "shared recipients can read devices" on public.traceguard_devices;
create policy "shared recipients can read devices" on public.traceguard_devices
for select to authenticated using (
  exists (
    select 1 from public.traceguard_device_shares s
    where s.device_id = traceguard_devices.id
      and s.recipient_user_id = (select auth.uid())
      and s.status = 'accepted'
      and s.expires_at > now()
  )
);
