-- Restrict invitation acceptance to the invited account and make audit identities immutable.
drop policy if exists "invitees accept their own shares" on public.traceguard_device_shares;
create policy "invitees accept their own shares" on public.traceguard_device_shares
for update to authenticated
using (lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email','')) and status = 'pending' and expires_at > now())
with check (
  lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email',''))
  and status = 'accepted'
  and recipient_user_id = (select auth.uid())
  and accepted_at is not null
);
revoke update on public.traceguard_device_shares from authenticated;
grant update (status, recipient_user_id, accepted_at, revoked_at) on public.traceguard_device_shares to authenticated;
