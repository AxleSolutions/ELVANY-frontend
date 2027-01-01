-- ============================================================================
-- ELVANY admin security
-- Run once in: Supabase Dashboard -> SQL Editor.  Safe to re-run.
--
-- 1. admin_users  : the list of people allowed into the management portal
-- 2. is_admin()   : used by the portal AND by the database policies
-- 3. admin policies on the store tables (additive; they do not remove anything)
-- 4. profiles     : stop customers from changing their own role
-- ============================================================================

-- 1. Admin list -------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

-- Clients can never write to this table. They can only read their own row.
revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

drop policy if exists admin_users_read_own on public.admin_users;
create policy admin_users_read_own on public.admin_users
  for select to authenticated
  using (user_id = auth.uid());

-- 2. is_admin() -------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Seed the first admin. This needs the account to exist already, so sign in
-- once with Google on the site, then run this statement again if it inserted 0 rows.
insert into public.admin_users (user_id, email)
select id, email
from auth.users
where lower(email) = 'elvanywear@gmail.com'
on conflict (user_id) do nothing;

-- To add or remove an admin later (SQL editor only):
--   insert into public.admin_users (user_id, email)
--     select id, email from auth.users where lower(email) = 'someone@example.com';
--   delete from public.admin_users where email = 'someone@example.com';

-- 3. Admin policies on store tables ------------------------------------------
-- Policies are OR-ed together, so these ADD admin access and keep whatever
-- the storefront already relies on. Tables that do not exist are skipped.
-- Note: a policy only has an effect when RLS is enabled on that table.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'products', 'product_stock', 'orders', 'order_items',
    'promotions', 'reviews', 'popup_ads', 'popup_ad_settings'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists admin_full_access on public.%I', t);
      execute format(
        'create policy admin_full_access on public.%I for all to authenticated
           using (public.is_admin()) with check (public.is_admin())', t);
    end if;
  end loop;
end $$;

-- 4. profiles: nobody but an admin can change a role ---------------------------
create or replace function public.profiles_protect_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null for the SQL editor / service role, which stay unrestricted.
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'client';
    elsif new.role is distinct from old.role then
      new.role := old.role;
    end if;
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.profiles') is not null then
    drop trigger if exists profiles_protect_role on public.profiles;
    create trigger profiles_protect_role
      before insert or update on public.profiles
      for each row execute function public.profiles_protect_role();
  end if;
end $$;

-- ============================================================================
-- 5. REQUIRED MANUAL CHECK: find policies that still let the public write.
--    Step 3 only adds admin access. If an older policy says "using (true)" for
--    insert/update/delete, anyone can still write and you must drop that policy.
--
--   select tablename, policyname, cmd, roles, qual, with_check
--   from pg_policies where schemaname = 'public' order by tablename, cmd;
--
--   select relname, relrowsecurity as rls_enabled
--   from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';
-- ============================================================================
