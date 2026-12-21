-- User-controlled cloud history, redaction and product-improvement preferences.
create table public.sabi_privacy_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  consents jsonb not null default '{}'::jsonb
    check (jsonb_typeof(consents) = 'object'),
  redact_personal_data_before_cloud boolean not null default true,
  save_conversation_history boolean not null default false,
  allow_model_improvement boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.sabi_privacy_preferences enable row level security;

create policy "Users can create their own SABI privacy preferences"
  on public.sabi_privacy_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can read their own SABI privacy preferences"
  on public.sabi_privacy_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can update their own SABI privacy preferences"
  on public.sabi_privacy_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
