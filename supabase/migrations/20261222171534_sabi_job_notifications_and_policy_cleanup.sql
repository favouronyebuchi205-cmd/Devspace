-- Remove duplicate policy/index definitions left by the earlier capability queue rollout.
drop index if exists public.sabi_capability_requests_active_key_idx;
drop policy if exists "Users create own capability requests" on public.sabi_capability_requests;
drop policy if exists "Users delete own capability requests" on public.sabi_capability_requests;
drop policy if exists "Users read own capability requests" on public.sabi_capability_requests;
drop policy if exists "Users update own capability requests" on public.sabi_capability_requests;

-- Persist job lifecycle changes as per-user inbox notifications.
create or replace function public.notify_sabi_sandbox_job_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  notification_kind text;
  notification_title text;
  notification_body text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status in ('claimed','building') then
    notification_kind := 'build_started';
    notification_title := 'Sandbox work started';
    notification_body := 'Your sandbox job is now ' || new.status || '.';
  elsif new.status = 'ready' then
    notification_kind := 'feature_ready';
    notification_title := 'Sandbox work is ready for review';
    notification_body := 'The sandbox job finished. Review its result before requesting any integration.';
  elsif new.status = 'failed' then
    notification_kind := 'build_failed';
    notification_title := 'Sandbox work failed';
    notification_body := 'The sandbox job failed. Review its logs and result in the sandbox.';
  elsif new.status = 'cancelled' then
    notification_kind := 'feature_disabled';
    notification_title := 'Sandbox work cancelled';
    notification_body := 'The sandbox job was cancelled.';
  else
    return new;
  end if;

  insert into public.sabi_notifications(user_id, kind, title, body, data)
  values (
    new.user_id,
    notification_kind,
    notification_title,
    notification_body,
    jsonb_build_object('jobId', new.id, 'capabilityRequestId', new.capability_request_id, 'status', new.status)
  );
  return new;
end;
$$;

drop trigger if exists sabi_sandbox_job_status_notification on public.sabi_sandbox_jobs;
create trigger sabi_sandbox_job_status_notification
after update of status on public.sabi_sandbox_jobs
for each row execute function public.notify_sabi_sandbox_job_status();