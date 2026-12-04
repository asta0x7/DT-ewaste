-- Keeps public.profiles in sync when Supabase Auth creates a user.
-- Requires public.profiles(id, full_name, phone) from the profiles table SQL.

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        phone = excluded.phone;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_profile_for_auth_user();

-- Backfill profiles for accounts that were created before the trigger existed.
insert into public.profiles as existing (id, full_name, phone)
select
  id,
  raw_user_meta_data ->> 'full_name',
  raw_user_meta_data ->> 'phone'
from auth.users
on conflict (id) do update
  set full_name = coalesce(excluded.full_name, existing.full_name),
      phone = coalesce(excluded.phone, existing.phone);
