-- 보통 8 고침: 이음B 구독 상태 = 입금 확인된 결제(paid)가 있을 때만 active
-- 체험·관리자 기한(subscriptions.source='eeum' 등)만으로는 active가 아님
-- CONNECT.md "구독 → 회원 상태": active = 입금 확인된 결제의 기간 끝이 지금보다 뒤

create or replace function public.us_subs_get(p_eeum_uid text)
returns jsonb language plpgsql security definer stable as $$
declare
  v_user_id uuid;
  v_role text;
  v_until timestamptz;
  v_plan_name text;
begin
  -- eeum_uid → 회원
  select id, member_type into v_user_id, v_role
    from public.profiles where eeum_uid = p_eeum_uid limit 1;
  if v_user_id is null then
    return jsonb_build_object('status', 'none');
  end if;

  -- 입금 확인된 결제 중 기간 끝이 가장 늦은 것
  select pay.period_end, p.name
    into v_until, v_plan_name
    from public.payments pay
    join public.plans p on p.id = pay.plan_id
    where pay.user_id = v_user_id
      and pay.status = 'paid'
      and pay.period_end is not null
      and pay.period_end > now()
    order by pay.period_end desc
    limit 1;

  if v_until is null then
    return jsonb_build_object('status', 'none');
  end if;

  return jsonb_build_object(
    'status', 'active',
    'until', to_char(v_until at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
    'role', v_role,
    'plan', coalesce(v_plan_name, '')
  );
end;
$$;
