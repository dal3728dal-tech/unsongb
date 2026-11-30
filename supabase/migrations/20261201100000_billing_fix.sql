-- billing 고침: plans.updated_at가 없는데 쓰던 것 제거, member_types null 방지
-- 보통5: us_billing_apply에서 plans UPDATE의 updated_at = now() 제거
-- 보통7: bank 칸 이름은 billing.js에서 고침 (name/number/holder)

create or replace function public.us_billing_apply(
  p_plans jsonb default '{}'::jsonb,
  p_config jsonb default '{}'::jsonb,
  p_changes jsonb default '{}'::jsonb,
  p_by text default ''
)
returns void language plpgsql security definer as $$
declare
  pid text;
  cols jsonb;
begin
  if p_plans is not null and p_plans != '{}'::jsonb then
    for pid, cols in select * from jsonb_each(p_plans) loop
      update public.plans set
        price = coalesce((cols->>'price')::int, price),
        active = coalesce((cols->>'active')::boolean, active),
        name = coalesce(cols->>'name', name),
        pay = coalesce(cols->>'pay', pay),
        months = coalesce((cols->>'months')::int, months),
        invoice = coalesce((cols->>'invoice')::boolean, invoice),
        invoice_price = coalesce((cols->>'invoice_price')::int, invoice_price),
        invoice_period = coalesce(cols->>'invoice_period', invoice_period),
        opt = case when cols ? 'opt' then coalesce(cols->'opt', opt) else opt end
      where id = pid;
    end loop;
  end if;

  if p_config is not null and p_config != '{}'::jsonb then
    for pid, cols in select * from jsonb_each(p_config) loop
      insert into public.app_config (key, value, updated_at) values (pid, cols, now())
        on conflict (key) do update set value = cols, updated_at = now();
    end loop;
  end if;

  if p_changes is not null and p_changes != '{}'::jsonb then
    insert into public.billing_log (changed_by, changes) values (p_by, p_changes);
  end if;
end;
$$;
