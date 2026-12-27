-- Notti sync (stage 5a). Run once on the Supabase project.
-- The server only holds encrypted text. It cannot read pages or files.

create sequence public.item_seq;

-- One row for each page. seq grows with every change, so a device asks for "everything after seq N".
create table public.items (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) between 1 and 80),
  seq bigint not null default nextval('public.item_seq'),
  deleted boolean not null default false,
  data text not null check (length(data) <= 8000000),
  primary key (user_id, id)
);
create index items_seq on public.items (user_id, seq);

-- The key that opens the pages, itself locked with the password and with the recovery key.
create table public.vaults (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  salt text not null check (length(salt) <= 100),
  by_password text not null check (length(by_password) <= 200),
  by_recovery text not null check (length(by_recovery) <= 200)
);

alter table public.items enable row level security;
alter table public.vaults enable row level security;
create policy own_items on public.items for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_vault on public.vaults for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.items, public.vaults from anon;
grant select, insert, update, delete on public.items, public.vaults to authenticated;
grant usage on sequence public.item_seq to authenticated;

-- Writes a page only if nobody changed it since this device last saw it. Returns the new seq, or null.
create function public.push_item(item_id text, body text, gone boolean, base bigint) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare done bigint;
begin
  -- One writer at a time for each person, so no device can skip a seq that is still being saved.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if base = 0 then
    insert into public.items (id, data, deleted) values (item_id, body, gone) on conflict do nothing returning seq into done;
  else
    update public.items set data = body, deleted = gone, seq = nextval('public.item_seq')
      where user_id = auth.uid() and id = item_id and seq = base returning seq into done;
  end if;
  return done;
end $$;
revoke execute on function public.push_item from public, anon;
grant execute on function public.push_item to authenticated;

-- Files (photos, recordings, attachments), encrypted too. Each person only reaches their own folder.
insert into storage.buckets (id, name, public, file_size_limit) values ('vault', 'vault', false, 52428800);
create policy own_files on storage.objects for all to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
