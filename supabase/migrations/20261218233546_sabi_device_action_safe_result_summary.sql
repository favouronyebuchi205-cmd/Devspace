-- Result summaries are fixed safe labels; never store arbitrary device or message data.
alter table public.sabi_device_action_requests
  add constraint sabi_device_action_result_summary_safe
  check (
    result_summary is null
    or result_summary in ('Completed on device.','Device execution failed.')
  );
