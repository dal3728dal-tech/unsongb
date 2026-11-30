-- 보안 고침: RLS 재귀 방지 + service_role 전용 함수 revoke

-- 1) 심각 3: RLS 재귀 방지용 is_admin 함수 (security definer = RLS 무시)
create or replace function public.us_is_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- profiles 관리자 정책 교체
drop policy if exists "관리자 전체" on public.profiles;
create policy "관리자 전체" on public.profiles for all
  using (public.us_is_admin());

-- subscriptions 관리자 정책 교체
drop policy if exists "관리자 전체" on public.subscriptions;
create policy "관리자 전체" on public.subscriptions for all
  using (public.us_is_admin());

-- payments 관리자 정책 교체
drop policy if exists "관리자 전체" on public.payments;
create policy "관리자 전체" on public.payments for all
  using (public.us_is_admin());

-- app_config 관리자 정책 교체
drop policy if exists "관리자 쓰기" on public.app_config;
create policy "관리자 쓰기" on public.app_config for all
  using (public.us_is_admin());

-- 2) 심각 2: service_role 전용 함수를 anon/authenticated가 부르지 못하게
revoke execute on function public.us_billing_get() from public, anon, authenticated;
revoke execute on function public.us_billing_apply(jsonb, jsonb, jsonb, text) from public, anon, authenticated;
revoke execute on function public.us_subs_get(text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- has_active_sub는 RLS에서 쓰므로 그대로 둠 (authenticated가 불러야 함)
-- us_is_admin도 RLS에서 쓰므로 revoke 안 함
