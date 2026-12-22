-- Enable live per-user job and notification updates for signed-in SABI clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sabi_sandbox_jobs'
  ) then
    alter publication supabase_realtime add table public.sabi_sandbox_jobs;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sabi_notifications'
  ) then
    alter publication supabase_realtime add table public.sabi_notifications;
  end if;
end $$;