-- Add covering indexes for SABI-owned foreign keys.
-- Existing DevSpace app-builder tables are intentionally untouched.
create index if not exists sabi_agent_approvals_run_user_idx
  on public.sabi_agent_approvals (run_id, user_id);

create index if not exists sabi_messages_conversation_user_idx
  on public.sabi_messages (conversation_id, user_id);

create index if not exists sabi_messages_user_idx
  on public.sabi_messages (user_id);
