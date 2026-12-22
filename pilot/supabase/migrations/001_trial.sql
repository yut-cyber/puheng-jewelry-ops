begin;

create table public.pilot_stores (
  code text primary key,
  name text not null
);

create table public.pilot_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  role text not null check (role in ('manager', 'finance', 'admin', 'viewer')),
  store_code text references public.pilot_stores(code),
  check ((role = 'manager') = (store_code is not null))
);

create table public.pilot_reports (
  id bigint generated always as identity primary key,
  store_code text not null references public.pilot_stores(code),
  period date not null check (extract(day from period) = 1),
  stage text not null default 'draft' check (stage in ('draft', 'review', 'closed')),
  revision integer not null default 1 check (revision > 0),
  target_profit bigint not null,
  sales bigint not null check (sales between 0 and 9999999999999),
  cost bigint not null check (cost between 0 and 9999999999999),
  expense bigint not null check (expense between 0 and 9999999999999),
  profit bigint generated always as (sales - cost - expense) stored,
  unique (store_code, period)
);

create table public.pilot_events (
  report_id bigint not null references public.pilot_reports(id),
  revision integer not null,
  action text not null,
  actor text not null,
  reason text,
  happened_at timestamptz not null default now(),
  primary key (report_id, revision)
);

create table public.pilot_snapshots (
  report_id bigint not null references public.pilot_reports(id),
  revision integer not null,
  formula text not null default 'R-OEM v1',
  sales bigint not null,
  cost bigint not null,
  expense bigint not null,
  profit bigint generated always as (sales - cost - expense) stored,
  actor text not null,
  happened_at timestamptz not null default now(),
  primary key (report_id, revision)
);

alter table public.pilot_stores enable row level security;
alter table public.pilot_members enable row level security;
alter table public.pilot_reports enable row level security;
alter table public.pilot_events enable row level security;
alter table public.pilot_snapshots enable row level security;

revoke all on public.pilot_stores, public.pilot_members, public.pilot_reports,
  public.pilot_events, public.pilot_snapshots from public, anon, authenticated;
grant select on public.pilot_stores, public.pilot_members, public.pilot_reports,
  public.pilot_events, public.pilot_snapshots to authenticated;

create policy own_member on public.pilot_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy scoped_store on public.pilot_stores for select to authenticated using (
  exists (select 1 from public.pilot_members m where m.user_id = (select auth.uid())
    and (m.role <> 'manager' or m.store_code = pilot_stores.code))
);
create policy scoped_report on public.pilot_reports for select to authenticated using (
  exists (select 1 from public.pilot_stores s where s.code = pilot_reports.store_code)
);
create policy scoped_event on public.pilot_events for select to authenticated using (
  exists (select 1 from public.pilot_reports r where r.id = pilot_events.report_id)
);
create policy scoped_snapshot on public.pilot_snapshots for select to authenticated using (
  exists (select 1 from public.pilot_reports r where r.id = pilot_snapshots.report_id)
);

create function public.pilot_change_report(
  p_report bigint, p_revision integer, p_action text,
  p_sales bigint default null, p_cost bigint default null, p_expense bigint default null,
  p_reason text default null
) returns public.pilot_reports
language plpgsql security definer set search_path = '' as $$
declare
  member public.pilot_members;
  report public.pilot_reports;
  next_stage text;
  reason text;
begin
  select * into member from public.pilot_members where user_id = auth.uid() for share;
  if not found or member.role not in ('manager', 'finance') then
    raise insufficient_privilege using message = '没有月报操作权限。';
  end if;
  if (member.role = 'manager' and p_action not in ('save', 'submit'))
    or (member.role = 'finance' and p_action not in ('approve', 'return', 'correct'))
    or p_action is null then
    raise insufficient_privilege using message = '当前角色无法执行此操作。';
  end if;

  select * into report from public.pilot_reports
    where id = p_report and (member.role = 'finance' or store_code = member.store_code) for update;
  if not found then raise insufficient_privilege using message = '无法访问这份月报。'; end if;
  if p_revision is distinct from report.revision then
    raise exception using errcode = 'PT409', message = '有同事先保存了新版，请载入最新版后再操作。';
  end if;

  next_stage := case
    when report.stage = 'draft' and p_action = 'save' then 'draft'
    when report.stage = 'draft' and p_action = 'submit' then 'review'
    when report.stage = 'review' and p_action = 'approve' then 'closed'
    when report.stage = 'review' and p_action = 'return' then 'draft'
    when report.stage = 'closed' and p_action = 'correct' then 'draft'
  end;
  if next_stage is null then
    raise exception using errcode = 'PT409', message = '当前月报状态无法执行此操作。';
  end if;

  if p_action in ('save', 'submit') then
    if p_sales is null or p_cost is null or p_expense is null
      or least(p_sales, p_cost, p_expense) < 0 or greatest(p_sales, p_cost, p_expense) > 9999999999999 then
      raise invalid_parameter_value using message = '请填写有效金额。';
    end if;
    report.sales := p_sales;
    report.cost := p_cost;
    report.expense := p_expense;
  end if;
  if p_action in ('return', 'correct') then
    reason := nullif(trim(p_reason), '');
    if reason is null or char_length(reason) > 200 then
      raise invalid_parameter_value using message = '请填写 1 到 200 字的退回或更正原因。';
    end if;
  end if;

  update public.pilot_reports set stage = next_stage, revision = report.revision + 1,
    sales = report.sales, cost = report.cost, expense = report.expense
    where id = p_report returning * into report;
  insert into public.pilot_events (report_id, revision, action, actor, reason)
    values (report.id, report.revision, p_action, member.name, reason);
  if p_action = 'approve' then
    insert into public.pilot_snapshots (report_id, revision, sales, cost, expense, actor)
      values (report.id, report.revision, report.sales, report.cost, report.expense, member.name);
  end if;
  return report;
end;
$$;
revoke all on function public.pilot_change_report(bigint, integer, text, bigint, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.pilot_change_report(bigint, integer, text, bigint, bigint, bigint, text) to authenticated;

create function public.pilot_assign_member(p_email text, p_name text, p_role text, p_store text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  perform 1 from public.pilot_members where user_id = auth.uid() and role = 'admin' for share;
  if not found then raise insufficient_privilege using message = '只有业务管理员可以分配权限。'; end if;
  if p_role is null or p_role not in ('manager', 'finance', 'viewer') then
    raise invalid_parameter_value using message = '请选择可分配的角色。';
  end if;
  select id into target from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if not found then raise invalid_parameter_value using message = '此邮箱还没有已确认的试点账号。'; end if;
  insert into public.pilot_members (user_id, name, role, store_code)
    values (target, trim(p_name), p_role, case when p_role = 'manager' then p_store end)
    on conflict (user_id) do update set name = excluded.name, role = excluded.role, store_code = excluded.store_code
    where pilot_members.role <> 'admin';
  if not found then raise insufficient_privilege using message = '业务管理员权限由项目所有者管理。'; end if;
end;
$$;
revoke all on function public.pilot_assign_member(text, text, text, text) from public, anon, authenticated;
grant execute on function public.pilot_assign_member(text, text, text, text) to authenticated;

insert into public.pilot_stores values ('flagship', '中央广场旗舰店'), ('mall', '万象商场店');
insert into public.pilot_reports (store_code, period, stage, target_profit, sales, cost, expense) values
  ('flagship', '2026-11-01', 'draft', 9100000, 186000000, 152500000, 24500000),
  ('mall', '2026-11-01', 'review', 4650000, 98500000, 80200000, 13100000);
insert into public.pilot_events (report_id, revision, action, actor)
  select id, revision, case stage when 'review' then 'submit' else 'save' end, '试点初始化' from public.pilot_reports;

commit;
