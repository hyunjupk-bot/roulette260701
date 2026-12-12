-- 여행 앱 "함께 쓰기" 저장소 (Supabase SQL Editor 에 전체를 붙여넣고 Run)
-- 비유: 방(코드)마다 사물함 하나. 코드를 아는 사람만 열 수 있고, 사물함 목록은 아무도 볼 수 없습니다.
-- 여러 번 실행해도 안전합니다.

create table if not exists trip_rooms (
  code       text primary key check (length(code) between 8 and 64),
  data       jsonb not null,
  rev        bigint not null default 1,
  updated_at timestamptz not null default now()
);

-- 표를 직접 읽고 쓰는 길은 모두 막습니다(정책 없음 = 접근 불가).
alter table trip_rooms enable row level security;
revoke all on trip_rooms from anon, authenticated;

create or replace function room_get(p_code text)
returns table(data jsonb, rev bigint, updated_at timestamptz)
language sql security definer set search_path = public as $$
  select data, rev, updated_at from trip_rooms where code = p_code
$$;

create or replace function room_rev(p_code text)
returns bigint
language sql security definer set search_path = public as $$
  select rev from trip_rooms where code = p_code
$$;

-- 마지막으로 저장한 쪽이 이깁니다(덮어쓰기). 저장할 때마다 rev 가 1 올라갑니다.
create or replace function room_put(p_code text, p_data jsonb)
returns bigint
language plpgsql security definer set search_path = public as $$
declare r bigint;
begin
  if p_code is null or length(p_code) < 8 then raise exception 'bad code'; end if;
  if octet_length(p_data::text) > 3000000 then raise exception 'too large'; end if;
  insert into trip_rooms(code, data) values (p_code, p_data)
  on conflict (code) do update
    set data = excluded.data, rev = trip_rooms.rev + 1, updated_at = now()
  returning rev into r;
  return r;
end $$;

grant execute on function room_get(text), room_rev(text), room_put(text, jsonb) to anon, authenticated;
