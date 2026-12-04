-- Run this once in the Supabase SQL Editor after creating the tables.
-- Assign app_metadata.role = "admin" to administrator users from a trusted
-- server/Admin API; never let a client update app_metadata.

create policy "Admins can read profiles"
on public.profiles for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can read all pickup requests"
on public.pickup_requests for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can update pickup requests"
on public.pickup_requests for update
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can read all recycling centers"
on public.recycling_centers for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can manage recycling centers"
on public.recycling_centers for all
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
