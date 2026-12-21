-- Query indexes for SABI conversation, memory, agent and sandbox views.
create index sabi_conversations_user_updated_idx
  on public.sabi_conversations (user_id, updated_at desc);
create index sabi_messages_conversation_created_idx
  on public.sabi_messages (conversation_id, created_at);
create index sabi_messages_conversation_user_idx
  on public.sabi_messages (conversation_id, user_id);
create index sabi_messages_user_idx
  on public.sabi_messages (user_id);
create index sabi_memory_user_updated_idx
  on public.sabi_memory_entries (user_id, updated_at desc);
create index sabi_agent_runs_user_created_idx
  on public.sabi_agent_runs (user_id, created_at desc);
create index sabi_agent_approvals_run_user_idx
  on public.sabi_agent_approvals (run_id, user_id);
create index sabi_agent_approvals_user_status_idx
  on public.sabi_agent_approvals (user_id, status, created_at desc);
create index sabi_sandbox_workspaces_user_created_idx
  on public.sabi_sandbox_workspaces (user_id, created_at desc);
