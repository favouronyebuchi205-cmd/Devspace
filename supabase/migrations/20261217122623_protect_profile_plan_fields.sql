drop policy if exists "Users can create their own profile" on public.profiles;
revoke insert on table public.profiles from authenticated;
