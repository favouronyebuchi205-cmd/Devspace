-- Restrict audit summaries to generic statuses; never store message or screen content.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sabi_device_action_result_summary_safe'
      and conrelid = 'public.sabi_device_action_requests'::regclass
  ) then
    alter table public.sabi_device_action_requests
      add constraint sabi_device_action_result_summary_safe
      check (result_summary is null or result_summary in ('Completed on device.','Device execution failed.'));
  end if;
end $$;
