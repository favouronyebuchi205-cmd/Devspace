-- Keep device action audit details immutable and enforce legal state transitions.
create or replace function public.sabi_guard_device_action_request_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id <> old.id or new.user_id <> old.user_id
     or new.capability <> old.capability or new.title <> old.title
     or new.details <> old.details or new.risk_level <> old.risk_level
     or new.requested_at <> old.requested_at or new.expires_at <> old.expires_at then
    raise exception 'Device action request details are immutable.';
  end if;

  if old.status = 'pending' and new.status not in ('pending','approved','denied','cancelled','expired') then
    raise exception 'Invalid device action status transition.';
  elsif old.status = 'approved' and new.status not in ('approved','executed','failed','cancelled') then
    raise exception 'Invalid device action status transition.';
  elsif old.status not in ('pending','approved') and new.status <> old.status then
    raise exception 'Completed device action requests are immutable.';
  end if;

  return new;
end;
$$;

drop trigger if exists sabi_guard_device_action_request_update on public.sabi_device_action_requests;
create trigger sabi_guard_device_action_request_update
before update on public.sabi_device_action_requests
for each row execute function public.sabi_guard_device_action_request_update();
