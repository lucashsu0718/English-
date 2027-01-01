-- 同步：每個帳號的進度和單字。一個帳號分成幾份，一份一列：
--   quiz 練習題的作答、cards 單字卡的進度、run 還沒背完的「一次背全部」、d.<代號> 匯入的一組單字
-- body 是網頁壓縮過的文字（C1. 開頭），資料庫不看裡面的內容。怎麼把兩台裝置合在一起，寫在 src/ui/05-merge.js。
create table public.saves (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  part text not null check (part ~ '^(quiz|cards|run|d\.[a-z0-9]{1,16})$'),
  rev bigint not null,                      -- 每次寫入都換一個新的，裝置用它來看自己手上的是不是最新的
  body text not null check (left(body, 3) in ('C0.', 'C1.')),
  at timestamptz not null default now(),
  primary key (user_id, part)
);

-- 只有本人看得到、改得到自己的那幾列
alter table public.saves enable row level security;
create policy "只能碰自己的" on public.saves for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on table public.saves from public, anon, authenticated;
grant select, insert, update, delete on table public.saves to authenticated;

-- 不給網頁直接用的東西放在 private，這個 schema 不對外開放
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 一個帳號最多 200 份、12 MB；全部加起來留在免費方案的 500 MB 以內
create function private.saves_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare n int; size bigint;
begin
  select count(*), coalesce(sum(octet_length(body)), 0) into n, size from public.saves where user_id = new.user_id and part <> new.part;
  if n >= 200 or size + octet_length(new.body) > 12000000 then raise exception 'account_full'; end if;
  if pg_total_relation_size('public.saves') > 400000000 then raise exception 'service_full'; end if;
  return new;
end $$;
revoke all on function private.saves_limit() from public, anon, authenticated;
create trigger saves_limit before insert or update on public.saves for each row execute function private.saves_limit();

-- 同步一次。have：這台裝置手上每一份的 rev；send：要存上來的 [{ p: 哪一份, b: 內容，null 是刪掉 }]。
-- 雲端有它沒看過的，就先不存，把那幾份還給它（newer，刪掉的是 null），它合在一起之後再送一次。所以誰都不會蓋掉誰。
create function public.sync(have jsonb default '{}', send jsonb default '[]') returns jsonb language plpgsql security invoker set search_path = '' as $$
declare me uuid := (select auth.uid()); newer jsonb; r bigint;
begin
  if me is null then raise exception 'login' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));       -- 同一個帳號的兩台裝置要排隊
  select jsonb_object_agg(coalesce(s.part, h.key), case when s.part is null then null else jsonb_build_array(s.rev, s.body) end) into newer
    from (select part, rev, body from public.saves where user_id = me) s full join jsonb_each_text(have) h on h.key = s.part
    where s.part is null or h.key is null or h.value::bigint <> s.rev;
  if newer is not null then return jsonb_build_object('ok', false, 'newer', newer); end if;
  r := (extract(epoch from clock_timestamp()) * 1000000)::bigint;
  delete from public.saves where user_id = me and part in (select x->>'p' from jsonb_array_elements(send) x where x->>'b' is null);
  insert into public.saves (user_id, part, rev, body) select me, x->>'p', r, x->>'b' from jsonb_array_elements(send) x where x->>'b' is not null
    on conflict (user_id, part) do update set rev = excluded.rev, body = excluded.body, at = now();
  return jsonb_build_object('ok', true, 'rev', r);
end $$;
revoke all on function public.sync(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.sync(jsonb, jsonb) to authenticated;

-- 註冊的門：同一個地方一小時 20 次、全部一小時 120 次，帳號總數 3,000。who 是打亂過的網路位址，只留一天
create table private.joins (who text not null, at timestamptz not null default now());
create index joins_at on private.joins (at);
alter table private.joins enable row level security;
create function public.join_gate(who text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7021);
  delete from private.joins j where j.at < now() - interval '1 day';
  if (select count(*) from private.joins j where j.at > now() - interval '1 hour' and j.who = join_gate.who) >= 20
    or (select count(*) from private.joins j where j.at > now() - interval '1 hour') >= 120 then return 'slow'; end if;
  if (select count(*) from auth.users) >= 3000 then return 'full'; end if;
  insert into private.joins (who) values (join_gate.who); return 'ok';
end $$;
revoke all on function public.join_gate(text) from public, anon, authenticated;
grant execute on function public.join_gate(text) to service_role;
