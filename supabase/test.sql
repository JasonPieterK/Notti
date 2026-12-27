insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception 'failed: %', what; end if; end $$;
grant execute on function pg_temp.check to authenticated, anon;

set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(public.push_item('p1', 'secret', false, 0) is not null, 'first write');
select pg_temp.check(public.push_item('p1', 'other', false, 0) is null, 'a second "new" write does not overwrite');
select pg_temp.check(public.push_item('p1', 'two', false, (select seq from public.items)) is not null, 'write on the latest version');
select pg_temp.check(public.push_item('p1', 'old', false, 1) is null, 'write on an old version is refused');
insert into public.vaults (salt, by_password, by_recovery) values ('s', 'p', 'r');
insert into storage.objects values ('vault', '00000000-0000-0000-0000-00000000000a/f1');

set test.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) from public.items) = 0, 'B cannot read A');
select pg_temp.check((select count(*) from public.vaults) = 0, 'B cannot read A vault');
select pg_temp.check((select count(*) from storage.objects) = 0, 'B cannot read A files');
update public.items set data = 'x'; delete from public.items; delete from storage.objects;
select pg_temp.check(public.push_item('p1', 'mine', false, 0) is not null, 'B has an own p1');
do $$ begin
  begin insert into public.items (user_id, id, data) values ('00000000-0000-0000-0000-00000000000a', 'evil', 'x'); raise exception 'B wrote as A';
  exception when insufficient_privilege then null; end;
  begin insert into storage.objects values ('vault', '00000000-0000-0000-0000-00000000000a/evil'); raise exception 'B wrote into A folder';
  exception when insufficient_privilege then null; end;
end $$;

set test.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select data from public.items) = 'two' and (select count(*) from storage.objects) = 1, 'A is untouched');
set role anon;
do $$ begin
  begin perform * from public.items; raise exception 'anon read'; exception when insufficient_privilege then null; end;
  begin perform public.push_item('x', 'x', false, 0); raise exception 'anon write'; exception when insufficient_privilege then null; end;
end $$;
