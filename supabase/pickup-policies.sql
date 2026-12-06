-- Run after creating public.pickup_requests and public.pickup_items.
-- Signed-in members and anonymous guest sessions can only create/read their own pickup records.
-- Supabase anonymous sign-ins use the authenticated database role and satisfy auth.uid() = user_id.
-- Admins can read all requests and update request status using app_metadata.role.

alter table public.pickup_requests enable row level security;
alter table public.pickup_items enable row level security;

grant select, insert, update on public.pickup_requests to authenticated;
grant select, insert on public.pickup_items to authenticated;

drop policy if exists "Users can view their own pickup requests" on public.pickup_requests;
create policy "Users can view their own pickup requests"
on public.pickup_requests for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create their own pickup requests" on public.pickup_requests;
create policy "Users can create their own pickup requests"
on public.pickup_requests for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Admins can read all pickup requests" on public.pickup_requests;
create policy "Admins can read all pickup requests"
on public.pickup_requests for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Admins can update pickup requests" on public.pickup_requests;
create policy "Admins can update pickup requests"
on public.pickup_requests for update to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Users can view items in their pickup requests" on public.pickup_items;
create policy "Users can view items in their pickup requests"
on public.pickup_items for select to authenticated
using (
  exists (
    select 1 from public.pickup_requests p
    where p.id = pickup_request_id and p.user_id = auth.uid()
  )
);

drop policy if exists "Users can add items to their pickup requests" on public.pickup_items;
create policy "Users can add items to their pickup requests"
on public.pickup_items for insert to authenticated
with check (
  exists (
    select 1 from public.pickup_requests p
    where p.id = pickup_request_id and p.user_id = auth.uid()
  )
);

drop policy if exists "Admins can manage pickup items" on public.pickup_items;
create policy "Admins can manage pickup items"
on public.pickup_items for all to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
