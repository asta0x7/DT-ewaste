-- Run once in Supabase SQL Editor to enable persistent reward points and requests.
-- Verified pickups earn 100 points each. Rejected requests release reserved points.

create table if not exists public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_code text not null check (reward_code in ('reusable_bottle', 'eco_kit', 'tree_planting')),
  points_spent integer not null check (points_spent > 0),
  status text not null default 'requested' check (status in ('requested', 'approved', 'fulfilled', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reward_redemptions_user_created_idx
  on public.reward_redemptions (user_id, created_at desc);
create index if not exists reward_redemptions_status_created_idx
  on public.reward_redemptions (status, created_at desc);

alter table public.reward_redemptions enable row level security;
grant select on public.reward_redemptions to authenticated;
grant update (status, updated_at) on public.reward_redemptions to authenticated;

drop policy if exists "Members can read their reward requests" on public.reward_redemptions;
create policy "Members can read their reward requests"
  on public.reward_redemptions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admins can read all reward requests" on public.reward_redemptions;
create policy "Admins can read all reward requests"
  on public.reward_redemptions for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Admins can update reward requests" on public.reward_redemptions;
create policy "Admins can update reward requests"
  on public.reward_redemptions for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.redeem_reward(p_reward_code text)
returns public.reward_redemptions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_cost integer;
  v_verified_count integer;
  v_reserved_points integer;
  v_redemption public.reward_redemptions;
begin
  if v_user_id is null then
    raise exception 'Sign in before requesting a reward.' using errcode = '28000';
  end if;

  v_cost := case p_reward_code
    when 'reusable_bottle' then 250
    when 'eco_kit' then 500
    when 'tree_planting' then 1000
    else null
  end;
  if v_cost is null then
    raise exception 'That reward is not available.' using errcode = '22023';
  end if;

  -- Serialize claims per member to prevent concurrent requests spending the same points.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select count(*)::integer into v_verified_count
  from public.pickup_requests
  where user_id = v_user_id and status = 'recycling_verified';

  select coalesce(sum(points_spent), 0)::integer into v_reserved_points
  from public.reward_redemptions
  where user_id = v_user_id and status <> 'rejected';

  if (v_verified_count * 100 - v_reserved_points) < v_cost then
    raise exception 'Not enough points for this reward.' using errcode = '22023';
  end if;

  insert into public.reward_redemptions (user_id, reward_code, points_spent)
  values (v_user_id, p_reward_code, v_cost)
  returning * into v_redemption;

  return v_redemption;
end;
$$;

revoke all on function public.redeem_reward(text) from public;
grant execute on function public.redeem_reward(text) to authenticated;
