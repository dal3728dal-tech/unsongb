-- 이음B 구독 상태 조회 (2026-11-30, CONNECT.md "구독 → 회원 상태")
-- eeum_uid로 그 회원의 구독 상태를 돌려 준다 (service_role만)
-- 여러 번 실행해도 됨

create or replace function public.us_subs_get(p_eeum_uid text)
returns jsonb language plpgsql security definer stable as $$
declare
  v_user_id uuid;
  v_role text;
  v_expires timestamptz;
  v_plan_name text;
begin
  -- eeum_uid → 회원
  select id, member_type into v_user_id, v_role
    from public.profiles where eeum_uid = p_eeum_uid limit 1;
  if v_user_id is null then
    return jsonb_build_object('status', 'none');
  end if;

  -- 구독
  select s.expires_at, p.name
    into v_expires, v_plan_name
    from public.subscriptions s
    left join public.payments pay
      on pay.user_id = s.user_id and pay.status = 'paid'
    left join public.plans p on p.id = pay.plan_id
    where s.user_id = v_user_id
    order by pay.confirmed_at desc nulls last
    limit 1;

  if v_expires is null or v_expires <= now() then
    return jsonb_build_object('status', 'none');
  end if;

  return jsonb_build_object(
    'status', 'active',
    'until', to_char(v_expires at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
    'role', v_role,
    'plan', coalesce(v_plan_name, '')
  );
end;
$$;

grant execute on function public.us_subs_get(text) to service_role;
