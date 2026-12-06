-- Run once in Supabase SQL Editor to support guest contact email and expose account details to administrators only.
-- The service-role-only auth.users table is never queried directly by the browser.

alter table public.pickup_requests
  add column if not exists contact_email text;

create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  full_name text,
  email text,
  phone text,
  account_type text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    coalesce(nullif(btrim(p.full_name), ''), nullif(u.raw_user_meta_data ->> 'full_name', ''), 'Name not provided'),
    coalesce(u.email, ''),
    coalesce(nullif(btrim(p.phone), ''), nullif(u.raw_user_meta_data ->> 'phone', ''), ''),
    case when u.is_anonymous then 'Guest' else 'Registered' end,
    u.created_at
  from auth.users as u
  left join public.profiles as p on p.id = u.id
  order by u.created_at desc;
end;
$$;

revoke all on function public.admin_list_users() from public;
revoke all on function public.admin_list_users() from anon;
grant execute on function public.admin_list_users() to authenticated;
