-- 산내면 콩두부 주문·배달 시스템 DB 설계
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요. (여러 번 실행해도 안전)

------------------------------------------------------------------
-- 0. 관리자 명단 (허용할 구글 이메일)
------------------------------------------------------------------
create table if not exists admins (
  email text primary key,
  name  text,
  created_at timestamptz not null default now()
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 마지막 관리자는 지울 수 없음 (모든 관리자가 사라져 아무도 못 들어오는 사고 방지)
--   관리자를 교체할 때는 새 관리자를 먼저 추가한 뒤 이전 관리자를 삭제하세요.
create or replace function keep_one_admin() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from admins) <= 1 then
    raise exception '마지막 관리자는 삭제할 수 없습니다. 새 관리자를 먼저 추가한 뒤 삭제해 주세요.';
  end if;
  return old;
end $$;
drop trigger if exists admins_keep_one on admins;
create trigger admins_keep_one before delete on admins
  for each row execute function keep_one_admin();

------------------------------------------------------------------
-- 1. 설정 (단가 등)
------------------------------------------------------------------
create table if not exists settings (
  key   text primary key,
  value text not null
);
insert into settings(key, value) values ('unit_price', '5000')
  on conflict (key) do nothing;

------------------------------------------------------------------
-- 2. 장소 (경로당 39 + 캠핑장 30)
------------------------------------------------------------------
create table if not exists places (
  id           uuid primary key default gen_random_uuid(),
  type         text not null check (type in ('경로당','캠핑장','단체','개인')),
  name         text not null,
  village      text,                 -- 마을/지역 (배달 순서 묶음용)
  address      text,
  contact_name text,
  phone        text,                 -- 직접 주문 본인 확인에 사용
  note         text,                 -- 운영 정보 등 비고
  active       boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (type, name)
);

-- 이미 만들어진 DB 를 위한 보완 (여러 번 실행해도 안전)
alter table places add column if not exists note text;

-- 주문자 구분에 '단체', '개인' 추가 + 단체·개인은 이름·연락처·배달 주소가 반드시 있어야 함
alter table places drop constraint if exists places_type_check;
alter table places add constraint places_type_check check (type in ('경로당','캠핑장','단체','개인'));
alter table places drop constraint if exists places_group_info_check;
alter table places add constraint places_group_info_check check (
  type in ('경로당','캠핑장')
  or (nullif(btrim(name),'') is not null and nullif(btrim(phone),'') is not null and nullif(btrim(address),'') is not null)
);

-- 전화번호는 숫자만 비교
create or replace function digits(t text) returns text
language sql immutable as $$ select regexp_replace(coalesce(t,''), '\D', '', 'g') $$;

------------------------------------------------------------------
-- 3. 주문(요청)과 배달(날짜별 실행)
------------------------------------------------------------------
create table if not exists orders (
  id            uuid primary key default gen_random_uuid(),
  place_id      uuid not null references places(id),
  qty           integer not null check (qty between 1 and 500),
  mode          text not null check (mode in ('once','repeat')),
  delivery_date date,                                    -- once
  repeat_dow    smallint check (repeat_dow between 1 and 5), -- repeat: 1=월 ... 5=금
  repeat_cycle  text check (repeat_cycle in ('매주','격주','매월 첫째 주')),
  repeat_start  date,
  status        text not null default '접수대기'
                check (status in ('접수대기','확정','반려','종료')),
  source        text not null default '직접'
                check (source in ('직접','전화','방문','문자','기타')),
  contact_phone text,
  contact_name  text,
  memo          text,
  created_by    text,                                    -- 대리 입력한 관리자 이메일
  created_at    timestamptz not null default now(),
  check ( (mode = 'once'   and delivery_date is not null)
       or (mode = 'repeat' and repeat_dow is not null and repeat_cycle is not null and repeat_start is not null) )
);
create index if not exists orders_status_idx on orders(status, created_at desc);

create table if not exists deliveries (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references orders(id) on delete cascade,
  place_id      uuid not null references places(id),
  delivery_date date not null,
  qty           integer not null check (qty > 0),
  status        text not null default '예정' check (status in ('예정','완료','취소')),
  delivered_at  timestamptz,
  memo          text,
  unique (order_id, delivery_date)
);
create index if not exists deliveries_date_idx on deliveries(delivery_date);

------------------------------------------------------------------
-- 4. 입금 (장소별 월 1건)
------------------------------------------------------------------
create table if not exists payments (
  id        uuid primary key default gen_random_uuid(),
  place_id  uuid not null references places(id),
  month     date not null check (month = date_trunc('month', month)::date),
  method    text check (method in ('계좌이체','현금','카드')),
  paid_at   date,
  memo      text,
  unique (place_id, month)
);

------------------------------------------------------------------
-- 5. 월별 청구·통계 보기
--    청구 = 배달 완료 건 수량 × 완료 처리한 시점의 단가 (단가를 바꿔도 지난 청구액은 그대로)
------------------------------------------------------------------
alter table deliveries add column if not exists unit_price int;

create or replace function set_delivery_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = '완료' then
    if new.unit_price is null then
      new.unit_price := (select value::int from settings where key = 'unit_price');
    end if;
  else
    new.unit_price := null;      -- 완료를 취소하면 단가 기록도 지움
  end if;
  return new;
end $$;

drop trigger if exists deliveries_price on deliveries;
create trigger deliveries_price before insert or update of status on deliveries
  for each row execute function set_delivery_price();

-- 이미 완료 처리된 배달에 현재 단가를 한 번 기록 (이후에는 위 트리거가 담당)
update deliveries set unit_price = (select value::int from settings where key = 'unit_price')
 where status = '완료' and unit_price is null;

create or replace view monthly_bills with (security_invoker = true) as
select
  p.id as place_id, p.type, p.name,
  date_trunc('month', d.delivery_date)::date as month,
  sum(d.qty)::int as qty,
  count(*)::int   as drops,
  sum(d.qty * coalesce(d.unit_price, (select value::int from settings where key = 'unit_price')))::int as amount,
  pay.id is not null as paid,
  pay.method, pay.paid_at, pay.memo
from deliveries d
join places p on p.id = d.place_id
left join payments pay
  on pay.place_id = d.place_id and pay.month = date_trunc('month', d.delivery_date)::date
where d.status = '완료'
group by p.id, p.type, p.name, date_trunc('month', d.delivery_date), pay.id, pay.method, pay.paid_at, pay.memo;

-- 월·구분별 배달 통계 (대시보드용)
create or replace view monthly_stats with (security_invoker = true) as
select
  date_trunc('month', d.delivery_date)::date as month,
  p.type,
  coalesce(sum(d.qty) filter (where d.status <> '취소'), 0)::int as qty,
  coalesce(sum(d.qty) filter (where d.status = '완료'), 0)::int as qty_done,
  (count(*) filter (where d.status <> '취소'))::int as drops,
  (count(*) filter (where d.status = '예정'))::int as drops_todo
from deliveries d
join places p on p.id = d.place_id
group by 1, 2;

------------------------------------------------------------------
-- 6. 주문 확정 → 배달 일정 생성 (관리자 전용)
------------------------------------------------------------------
-- 정기 배달 일정은 "앞으로 N일까지" 항상 만들어 둡니다 (기본 90일, settings.repeat_horizon_days 로 변경 가능)
insert into settings(key, value) values ('repeat_horizon_days', '90') on conflict (key) do nothing;

create or replace function _repeat_horizon() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(value, '')::int from settings where key = 'repeat_horizon_days'), 90);
$$;

-- (내부용) 정기 배달 규칙에 맞는 날짜 계산. 시작일부터 세기 때문에 언제 호출해도 같은 날짜가 나옴
create or replace function _repeat_dates(o orders, p_from date, p_until date)
returns setof date
language plpgsql immutable as $$
declare d date; d2 date; step int;
begin
  if o.repeat_cycle = '매월 첫째 주' then
    d := date_trunc('month', o.repeat_start)::date;
    loop
      d2 := d + (((o.repeat_dow - extract(isodow from d)::int) + 7) % 7);   -- 그 달의 첫 지정 요일
      exit when d2 > p_until;
      if d2 >= o.repeat_start and d2 >= p_from then return next d2; end if;
      d := (d + interval '1 month')::date;
    end loop;
  else
    step := case o.repeat_cycle when '격주' then 14 else 7 end;
    d := o.repeat_start + (((o.repeat_dow - extract(isodow from o.repeat_start)::int) + 7) % 7);
    while d <= p_until loop
      if d >= p_from then return next d; end if;
      d := d + step;
    end loop;
  end if;
end $$;

-- (내부용) 기간 안의 정기 배달을 만들기. 이미 있는 날짜(취소한 날짜 포함)는 건드리지 않음
create or replace function _extend_order(o orders, p_from date, p_until date)
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into deliveries(order_id, place_id, delivery_date, qty)
  select o.id, o.place_id, d, o.qty from _repeat_dates(o, p_from, p_until) as d
  on conflict (order_id, delivery_date) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 주문 확정 (p_occurrences 는 이전 버전과의 호환용이며 사용하지 않음)
create or replace function confirm_order(p_order uuid, p_occurrences int default 12)
returns int
language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  n int := 0;
begin
  if not is_admin() then raise exception '관리자만 사용할 수 있습니다'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception '주문을 찾을 수 없습니다'; end if;
  if o.status = '확정' then return 0; end if;

  if o.mode = 'once' then
    insert into deliveries(order_id, place_id, delivery_date, qty)
    values (o.id, o.place_id, o.delivery_date, o.qty)
    on conflict do nothing;
    n := 1;
  else
    n := _extend_order(o, o.repeat_start, greatest(o.repeat_start, current_date) + _repeat_horizon());
  end if;

  update orders set status = '확정' where id = o.id;
  return n;
end $$;

-- 정기 배달 연장 (관리자 전용): 확정된 정기 주문의 일정을 기준일까지 채움
--   p_order 를 비우면 모든 정기 주문, p_until 을 비우면 오늘 + 기본 기간(90일)
create or replace function extend_repeat_orders(p_order uuid default null, p_until date default null)
returns int
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; total int := 0; u date;
begin
  if not is_admin() then raise exception '관리자만 사용할 수 있습니다'; end if;
  u := coalesce(p_until, current_date + _repeat_horizon());
  if u > current_date + 730 then raise exception '연장은 오늘부터 최대 2년까지만 할 수 있습니다'; end if;
  if u < current_date then return 0; end if;
  for o in select * from orders where mode = 'repeat' and status = '확정' and (p_order is null or id = p_order) loop
    total := total + _extend_order(o, greatest(o.repeat_start, current_date), u);
  end loop;
  return total;
end $$;

-- 정기 주문 수정 (관리자 전용): 적용 시작일부터 수량·요일·주기를 바꿈
--   · 수량만 바꾸면: 시작일 이후 '예정' 배달의 수량만 변경 (건너뜀으로 취소한 날짜는 그대로)
--   · 요일/주기를 바꾸면: 시작일 이후 '예정'·'취소' 배달을 지우고 새 규칙으로 다시 생성
--   · 이미 '완료'한 배달과 시작일 이전 배달은 어떤 경우에도 건드리지 않음 (청구 보존)
create or replace function amend_repeat_order(p_order uuid, p_qty int, p_dow int, p_cycle text, p_from date)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  rule_changed boolean;
  n_upd int := 0; n_del int := 0; n_new int := 0;
begin
  if not is_admin() then raise exception '관리자만 사용할 수 있습니다'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception '주문을 찾을 수 없습니다'; end if;
  if o.mode <> 'repeat' or o.status <> '확정' then raise exception '확정된 정기 주문만 수정할 수 있습니다'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 200 then raise exception '수량은 1~200모 사이로 입력해 주세요'; end if;
  if p_dow is null or p_dow not between 1 and 5 then raise exception '요일은 월~금 중에서 골라 주세요'; end if;
  if p_cycle is null or p_cycle not in ('매주','격주','매월 첫째 주') then raise exception '주기가 올바르지 않습니다'; end if;
  if p_from is null or p_from < current_date then raise exception '적용 시작일은 오늘 이후여야 합니다'; end if;
  if p_from > current_date + 365 then raise exception '적용 시작일은 오늘부터 1년 이내여야 합니다'; end if;

  rule_changed := (p_dow <> o.repeat_dow or p_cycle <> o.repeat_cycle);
  if not rule_changed and p_qty = o.qty then raise exception '변경된 내용이 없습니다'; end if;

  if not rule_changed then
    update deliveries set qty = p_qty
     where order_id = o.id and status = '예정' and delivery_date >= p_from;
    get diagnostics n_upd = row_count;
    update orders set qty = p_qty where id = o.id;
  else
    delete from deliveries
     where order_id = o.id and status in ('예정','취소') and delivery_date >= p_from;
    get diagnostics n_del = row_count;
    update orders set qty = p_qty, repeat_dow = p_dow, repeat_cycle = p_cycle, repeat_start = p_from
     where id = o.id returning * into o;
    n_new := _extend_order(o, p_from, p_from + _repeat_horizon());
  end if;

  return jsonb_build_object('mode', case when rule_changed then 'schedule' else 'qty' end,
                            'updated', n_upd, 'removed', n_del, 'created', n_new);
end $$;

------------------------------------------------------------------
-- 7. 비로그인(직접 주문)용 안전한 창구
--    anon 은 테이블을 직접 읽거나 쓸 수 없고, 아래 함수만 호출할 수 있음
--    - 일반 주소: 장소 선택 + 등록된 연락처 일치
--    - 전용 링크: 장소별 order_token (링크를 아는 사람만 접수, 관리자가 재발급 가능)
------------------------------------------------------------------
-- 장소별 전용 링크 코드 (이미 만들어진 DB 도 안전하게 보완)
alter table places add column if not exists order_token text;
update places set order_token = replace(gen_random_uuid()::text, '-', '') where order_token is null;
alter table places alter column order_token set default replace(gen_random_uuid()::text, '-', '');
alter table places alter column order_token set not null;
create unique index if not exists places_order_token_key on places(order_token);

-- 관리자 연락처 안내(선택): insert into settings values ('contact_phone','054-000-0000') on conflict (key) do update set value=excluded.value;
insert into settings(key, value) values ('contact_phone', '') on conflict (key) do nothing;

-- 장소 목록(연락처 번호는 제외, 등록 여부만 표시)
drop function if exists public_places();
create or replace function public_places()
returns table(id uuid, type text, name text, has_phone boolean)
language sql stable security definer set search_path = public as $$
  -- 단체·개인은 공개 목록에 나오지 않음(개인정보): 각자 전용 링크로만 주문
  select id, type, name, digits(phone) <> '' from places where active and type in ('경로당','캠핑장') order by type, sort_order, name;
$$;

-- 화면에 필요한 공개 설정(단가, 관리자 연락처)
-- 일반 주소(index.html)에서 '장소 선택 + 등록된 연락처'로 주문하는 방식을 허용할지 (관리자 화면에서 켜고 끔)
-- 카카오톡 전용 링크가 자리 잡은 뒤에는 끄는 것을 권장: 연락처를 무작위로 대입해 맞히는 시도를 원천 차단합니다.
insert into settings(key, value) values ('phone_order_enabled', 'true') on conflict (key) do nothing;

create or replace function _phone_order_enabled() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value from settings where key = 'phone_order_enabled'), 'true') <> 'false';
$$;

drop function if exists public_info();
create or replace function public_info()
returns table(unit_price int, contact_phone text, phone_order boolean)
language sql stable security definer set search_path = public as $$
  select (select value::int from settings where key = 'unit_price'),
         (select nullif(value, '') from settings where key = 'contact_phone'),
         _phone_order_enabled();
$$;

-- 전용 링크 코드로 장소 찾기
create or replace function place_by_token(p_token text)
returns table(id uuid, type text, name text)
language sql stable security definer set search_path = public as $$
  select id, type, name from places where order_token = p_token and active;
$$;

-- (내부용) 주문 저장: 입력 검토와 하루 접수 제한 포함. 외부에서 직접 호출할 수 없음
create or replace function _insert_order(
  p_place uuid, p_contact_phone text, p_qty int, p_mode text,
  p_date date, p_dow int, p_cycle text, p_start date, p_memo text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare pl places%rowtype; new_id uuid;
begin
  select * into pl from places where id = p_place and active;
  if not found then raise exception '장소를 찾을 수 없습니다'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 200 then
    raise exception '수량은 1~200모 사이로 입력해 주세요';
  end if;
  if p_mode = 'once' then
    if p_date is null or p_date <= current_date then
      raise exception '희망 배달일은 내일 이후여야 합니다';
    end if;
  elsif p_mode = 'repeat' then
    if p_dow is null or p_dow not between 1 and 5
       or p_cycle is null or p_cycle not in ('매주','격주','매월 첫째 주')
       or p_start is null or p_start <= current_date then
      raise exception '정기 배달은 요일, 주기, 시작일(내일 이후)을 모두 입력해 주세요';
    end if;
  else
    raise exception '배달 방식이 올바르지 않습니다';
  end if;
  if (select count(*) from orders where place_id = p_place
        and status = '접수대기' and created_at > now() - interval '1 day') >= 5 then
    raise exception '접수 대기 주문이 너무 많습니다. 관리자에게 문의해 주세요.';
  end if;

  insert into orders(place_id, qty, mode, delivery_date, repeat_dow, repeat_cycle, repeat_start,
                     contact_phone, contact_name, memo, source)
  values (p_place, p_qty, p_mode,
          case when p_mode = 'once' then p_date end,
          case when p_mode = 'repeat' then p_dow end,
          case when p_mode = 'repeat' then p_cycle end,
          case when p_mode = 'repeat' then p_start end,
          nullif(left(p_contact_phone, 20), ''), pl.contact_name, nullif(left(p_memo, 200), ''), '직접')
  returning id into new_id;
  return new_id;
end $$;

-- 주문 접수 (일반 주소): 연락처가 등록된 번호와 일치해야 함
create or replace function submit_order(
  p_place uuid, p_phone text, p_qty int, p_mode text,
  p_date date default null, p_dow int default null, p_cycle text default null,
  p_start date default null, p_memo text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare pl places%rowtype;
begin
  if not _phone_order_enabled() then
    raise exception '이 주소에서는 주문할 수 없습니다. 카카오톡으로 받은 주문 링크를 눌러 주문하시거나 관리자에게 전화로 문의해 주세요.';
  end if;
  select * into pl from places where id = p_place and active;
  if not found then raise exception '장소를 찾을 수 없습니다'; end if;
  if digits(pl.phone) = '' then
    raise exception '이 장소는 연락처가 등록되어 있지 않습니다. 관리자에게 전화로 문의해 주세요.';
  end if;
  if digits(pl.phone) <> digits(p_phone) then
    raise exception '등록된 연락처와 일치하지 않습니다. 관리자에게 전화로 문의해 주세요.';
  end if;
  return _insert_order(p_place, p_phone, p_qty, p_mode, p_date, p_dow, p_cycle, p_start, p_memo);
end $$;

-- 주문 접수 (전용 링크): 링크 코드가 맞으면 접수, 연락처 입력은 선택
create or replace function submit_order_by_token(
  p_token text, p_qty int, p_mode text,
  p_date date default null, p_dow int default null, p_cycle text default null,
  p_start date default null, p_memo text default null, p_phone text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select id into pid from places where order_token = p_token and active;
  if pid is null then
    raise exception '이 링크는 더 이상 사용할 수 없습니다. 관리자에게 전화로 문의해 주세요.';
  end if;
  return _insert_order(pid, p_phone, p_qty, p_mode, p_date, p_dow, p_cycle, p_start, p_memo);
end $$;

-- (내부용) 장소의 최근 주문과 배달 상태
create or replace function _orders_of(p_place uuid)
returns table(order_id uuid, created_at timestamptz, qty int, mode text,
              status text, delivery_date date, delivery_status text)
language sql stable security definer set search_path = public as $$
  select o.id, o.created_at, o.qty, o.mode, o.status, d.delivery_date, d.status
  from orders o
  left join deliveries d on d.order_id = o.id and d.delivery_date >= current_date - 30
  where o.place_id = p_place and o.created_at > now() - interval '120 days'
  order by o.created_at desc, d.delivery_date
  limit 40;
$$;

-- 내 주문 확인 (일반 주소): 장소 + 연락처가 맞을 때만
create or replace function lookup_orders(p_place uuid, p_phone text)
returns table(order_id uuid, created_at timestamptz, qty int, mode text,
              status text, delivery_date date, delivery_status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not _phone_order_enabled() then
    raise exception '이 주소에서는 조회할 수 없습니다. 카카오톡으로 받은 주문 링크로 접속해 주세요.';
  end if;
  if not exists (select 1 from places where id = p_place and active
                 and digits(phone) <> '' and digits(phone) = digits(p_phone)) then
    raise exception '등록된 연락처와 일치하지 않습니다';
  end if;
  return query select * from _orders_of(p_place);
end $$;

-- (내부용) 장소의 가장 최근 주문 (반려는 제외): 주문서 자동 채우기에 사용
create or replace function _last_order(p_place uuid)
returns table(qty int, mode text, repeat_dow int, repeat_cycle text, memo text, last_delivery date, ordered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.qty, o.mode, o.repeat_dow::int, o.repeat_cycle, o.memo,
         case when o.mode = 'once' then o.delivery_date
              else (select max(d.delivery_date) from deliveries d where d.order_id = o.id and d.status <> '취소') end,
         o.created_at
  from orders o
  where o.place_id = p_place and o.status in ('접수대기','확정','종료')
  order by o.created_at desc limit 1;
$$;

-- 지난 주문 확인 (전용 링크)
create or replace function last_order_by_token(p_token text)
returns table(qty int, mode text, repeat_dow int, repeat_cycle text, memo text, last_delivery date, ordered_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare pid uuid;
begin
  select id into pid from places where order_token = p_token and active;
  if pid is null then raise exception '이 링크는 더 이상 사용할 수 없습니다'; end if;
  return query select * from _last_order(pid);
end $$;

-- 지난 주문 확인 (일반 주소): 장소 + 연락처가 맞을 때만
create or replace function last_order(p_place uuid, p_phone text)
returns table(qty int, mode text, repeat_dow int, repeat_cycle text, memo text, last_delivery date, ordered_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not _phone_order_enabled() then
    raise exception '이 주소에서는 조회할 수 없습니다. 카카오톡으로 받은 주문 링크로 접속해 주세요.';
  end if;
  if not exists (select 1 from places where id = p_place and active
                 and digits(phone) <> '' and digits(phone) = digits(p_phone)) then
    raise exception '등록된 연락처와 일치하지 않습니다';
  end if;
  return query select * from _last_order(p_place);
end $$;

-- 내 주문 확인 (전용 링크)
create or replace function lookup_orders_by_token(p_token text)
returns table(order_id uuid, created_at timestamptz, qty int, mode text,
              status text, delivery_date date, delivery_status text)
language plpgsql stable security definer set search_path = public as $$
declare pid uuid;
begin
  select id into pid from places where order_token = p_token and active;
  if pid is null then raise exception '이 링크는 더 이상 사용할 수 없습니다'; end if;
  return query select * from _orders_of(pid);
end $$;

-- 전용 링크 재발급 (관리자 전용): 이전 링크는 즉시 무효
create or replace function regenerate_order_token(p_place uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not is_admin() then raise exception '관리자만 사용할 수 있습니다'; end if;
  update places set order_token = replace(gen_random_uuid()::text, '-', '')
   where id = p_place returning order_token into t;
  if t is null then raise exception '장소를 찾을 수 없습니다'; end if;
  return t;
end $$;


------------------------------------------------------------------
-- 8. 권한 (RLS)
------------------------------------------------------------------
alter table admins     enable row level security;
alter table settings   enable row level security;
alter table places     enable row level security;
alter table orders     enable row level security;
alter table deliveries enable row level security;
alter table payments   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['admins','settings','places','orders','deliveries','payments'] loop
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- 앞으로 만들어지는 표·함수가 비로그인(anon)에게 자동으로 열리지 않도록 기본 권한도 정리
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- (참고) 함수는 만들면 기본으로 모두에게 실행 권한이 생기는 것이 PostgreSQL 의 규칙입니다. 이 스크립트를 실행할 때마다
--  아래 revoke 가 모든 함수의 권한을 다시 회수하므로, 새 함수를 SQL 로 직접 만들었다면 이 스크립트를 한 번 더 실행하세요.

-- 기본 권한 정리: 비로그인(anon)은 테이블 접근 불가, 필요한 함수만 허용
revoke all on all tables in schema public from anon;
-- 모든 함수의 실행 권한을 먼저 전부 회수한 뒤, 필요한 것만 아래에서 다시 허용합니다.
-- (내부용 함수 _insert_order, _extend_order, _orders_of, _repeat_dates, digits 등은 아무에게도 열지 않음:
--  이 함수들은 보안 규칙을 건너뛰고 동작하므로 로그인한 일반 사용자도 직접 호출하면 안 됩니다)
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public_places()                          to anon, authenticated;
grant execute on function public_info()                            to anon, authenticated;
grant execute on function place_by_token(text)                     to anon, authenticated;
grant execute on function submit_order_by_token(text,int,text,date,int,text,date,text,text) to anon, authenticated;
grant execute on function lookup_orders_by_token(text)             to anon, authenticated;
grant execute on function last_order_by_token(text)                to anon, authenticated;
grant execute on function last_order(uuid,text)                    to anon, authenticated;
grant execute on function regenerate_order_token(uuid)             to authenticated;
grant execute on function submit_order(uuid,text,int,text,date,int,text,date,text) to anon, authenticated;
grant execute on function lookup_orders(uuid,text)                 to anon, authenticated;
grant execute on function confirm_order(uuid,int)                  to authenticated;
grant execute on function extend_repeat_orders(uuid,date)           to authenticated;
grant execute on function amend_repeat_order(uuid,int,int,text,date) to authenticated;
grant execute on function is_admin()                               to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

------------------------------------------------------------------
-- 9. 첫 관리자 등록 (아래 이메일을 본인 구글 이메일로 바꿔서 실행)
------------------------------------------------------------------
-- insert into admins(email, name) values ('your.name@gmail.com', '홍길동');
