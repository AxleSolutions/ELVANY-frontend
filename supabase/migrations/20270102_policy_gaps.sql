-- ============================================================================
-- Follow-up to 20270102_admin_security.sql. Run it AFTER that one. Safe to re-run.
-- Fixes the gaps found in pg_policies:
--   * admin access on the 3 tables that had RLS on but no policy at all
--   * storefront read access to variants/stock (products page embeds them)
--   * orders read policy that checked a JWT "role" claim that is never 'admin'
--   * customers could not read/update their own profile
-- ============================================================================

-- 1. Admin access on tables that had no policy --------------------------------
do $$
declare t text;
begin
  foreach t in array array['user_addresses', 'product_variants', 'newsletter_subscribers']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists admin_full_access on public.%I', t);
      execute format(
        'create policy admin_full_access on public.%I for all to authenticated
           using (public.is_admin()) with check (public.is_admin())', t);
    end if;
  end loop;
end $$;

-- 2. Storefront can read variants and stock of ACTIVE products ----------------
drop policy if exists "Public read variants of active products" on public.product_variants;
create policy "Public read variants of active products" on public.product_variants
  for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_variants.product_id and p.is_active = true));

drop policy if exists "Public read stock of active products" on public.product_stock;
create policy "Public read stock of active products" on public.product_stock
  for select to anon, authenticated
  using (exists (select 1 from public.product_variants v
                 join public.products p on p.id = v.product_id
                 where v.id = product_stock.variant_id and p.is_active = true));

-- 3. orders: replace the policy that checked auth.jwt()->>'role' = 'admin' ----
--    (that claim is always 'authenticated' or 'anon'; admins are covered by
--     admin_full_access from the first migration)
drop policy if exists "Users can read own orders" on public.orders;
create policy "Users can read own orders" on public.orders
  for select to authenticated
  using (auth.uid() = user_id);

-- 4. profiles: customers manage only their own row ----------------------------
--    (role changes are blocked by the profiles_protect_role trigger)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

-- 5. newsletter: visitors may subscribe, nobody but admins can read the list ---
do $$
begin
  if to_regclass('public.newsletter_subscribers') is not null then
    drop policy if exists "Anyone can subscribe" on public.newsletter_subscribers;
    create policy "Anyone can subscribe" on public.newsletter_subscribers
      for insert to anon, authenticated with check (true);
  end if;
end $$;
