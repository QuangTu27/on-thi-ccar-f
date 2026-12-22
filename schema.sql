-- Mỗi dòng là tiến trình của một người, khóa là SHA-256 của mã đồng bộ. Máy chủ không lưu mã gốc.
create table public.progress (
  code_hash text primary key,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1000000),
  v bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;
revoke all on public.progress from anon, authenticated;
grant select on public.progress to anon;
grant update (data, v, updated_at) on public.progress to anon;

create function public.sync_hash() returns text
language sql stable security invoker set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-sync-code', ''), 'UTF8')), 'hex')
$$;

create policy "Chi doc dong khop ma" on public.progress for select to anon
  using (code_hash = (select public.sync_hash()));
create policy "Chi sua dong khop ma" on public.progress for update to anon
  using (code_hash = (select public.sync_hash()))
  with check (code_hash = (select public.sync_hash()));

-- Gộp sâu: đối tượng gộp với đối tượng, còn lại thì thay thế (giống hàm merge ở trang).
create function public.jsonb_deep_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable security invoker set search_path = ''
as $$
declare k text; x jsonb;
begin
  if jsonb_typeof(b) is distinct from 'object' then return b; end if;
  if jsonb_typeof(a) is distinct from 'object' then a := '{}'::jsonb; end if;
  for k, x in select * from jsonb_each(b) loop
    a := a || jsonb_build_object(k, case when jsonb_typeof(x) = 'object' then public.jsonb_deep_merge(a -> k, x) else x end);
  end loop;
  return a;
end $$;

-- Lấy tiến trình; trả data = null nếu máy đã có bản mới nhất. Mã sai thì trả null.
create function public.sync_get(since bigint default 0) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('v', p.v, 'data', case when p.v = since then null else p.data end)
  from public.progress p where p.code_hash = (select public.sync_hash())
$$;

create function public.sync_patch(patch jsonb) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  update public.progress p
  set data = public.jsonb_deep_merge(p.data, patch), v = p.v + 1, updated_at = now()
  where p.code_hash = (select public.sync_hash()) and jsonb_typeof(patch) = 'object'
  returning jsonb_build_object('v', p.v, 'data', p.data)
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.sync_hash(), public.jsonb_deep_merge(jsonb, jsonb), public.sync_get(bigint), public.sync_patch(jsonb) to anon;

-- Thêm một mã mới (chỉ chủ dự án chạy được, trong SQL Editor). Thay phần trong ngoặc, viết liền, chữ in hoa:
-- insert into public.progress (code_hash) values (encode(sha256(convert_to('MA16KYTU', 'UTF8')), 'hex'));
