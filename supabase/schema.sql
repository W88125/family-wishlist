-- Family wishlist database
-- Run once in Supabase: SQL Editor -> New query -> paste this whole file -> Run.
-- Before running, change the family code on the LAST line.
--
-- How access works: the tables are locked (row level security, no policies),
-- so the public key in the website cannot read them directly. Everything goes
-- through the wl_* functions below, and each one checks the family code.
-- The functions also hide surprises: a person never sees who claimed their
-- gifts, nor ideas that other people added for them.

create extension if not exists pgcrypto;

create table if not exists public.wl_config (
  key   text primary key,
  value text not null
);

create table if not exists public.wl_people (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists wl_people_name_key on public.wl_people (lower(btrim(name)));

create table if not exists public.wl_items (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.wl_people(id) on delete cascade,
  added_by_id   uuid not null references public.wl_people(id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 120),
  url           text check (url is null or (url ~* '^https?://' and char_length(url) <= 1000)),
  price         numeric(10,2) check (price is null or price >= 0),
  notes         text check (notes is null or char_length(notes) <= 500),
  priority      smallint not null default 2 check (priority between 1 and 3),
  claimed_by_id uuid references public.wl_people(id) on delete set null,
  purchased     boolean not null default false,
  archived      boolean not null default false,
  created_at    timestamptz not null default now()
);

alter table public.wl_config enable row level security;
alter table public.wl_people enable row level security;
alter table public.wl_items  enable row level security;
revoke all on public.wl_config, public.wl_people, public.wl_items from anon, authenticated;

-- Internal: raise if the family code (or the person) is wrong.
create or replace function public.wl_check(p_code text, p_viewer uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_code is null or not exists (select 1 from wl_config c where c.key = 'family_code' and c.value = p_code) then
    perform pg_sleep(1); -- slows down guessing
    raise exception 'bad_code';
  end if;
  if p_viewer is not null and not exists (select 1 from wl_people p where p.id = p_viewer) then
    raise exception 'unknown_person';
  end if;
end $$;
revoke execute on function public.wl_check(text, uuid) from public, anon, authenticated;

create or replace function public.wl_login(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from wl_config c where c.key = 'family_code' and c.value = p_code) then
    return true;
  end if;
  perform pg_sleep(1);
  return false;
end $$;

create or replace function public.wl_people(p_code text)
returns table (id uuid, name text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform wl_check(p_code);
  return query select p.id, p.name from wl_people p order by lower(p.name);
end $$;

create or replace function public.wl_add_person(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; n text := btrim(p_name);
begin
  perform wl_check(p_code);
  select p.id into v from wl_people p where lower(btrim(p.name)) = lower(n);
  if v is null then
    insert into wl_people (name) values (n) returning wl_people.id into v;
  end if;
  return v;
end $$;

create or replace function public.wl_items(p_code text, p_viewer uuid)
returns table (
  id uuid, recipient_id uuid, added_by_id uuid, title text, url text, price numeric,
  notes text, priority smallint, claimed_by_id uuid, purchased boolean, archived boolean,
  created_at timestamptz
) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform wl_check(p_code, p_viewer);
  if p_viewer is null then raise exception 'unknown_person'; end if;
  return query
  select i.id, i.recipient_id, i.added_by_id, i.title, i.url, i.price, i.notes, i.priority,
         case when i.recipient_id = p_viewer then null else i.claimed_by_id end,
         case when i.recipient_id = p_viewer then false else i.purchased end,
         i.archived, i.created_at
    from wl_items i
   where not (i.recipient_id = p_viewer and i.added_by_id <> p_viewer)
     and (not i.archived or i.claimed_by_id = p_viewer)
   order by i.priority, i.created_at;
end $$;

create or replace function public.wl_save_item(
  p_code text, p_viewer uuid, p_id uuid, p_recipient uuid, p_title text,
  p_url text, p_price numeric, p_notes text, p_priority int
) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform wl_check(p_code, p_viewer);
  if p_id is null then
    insert into wl_items (recipient_id, added_by_id, title, url, price, notes, priority)
    values (p_recipient, p_viewer, btrim(p_title), nullif(btrim(p_url), ''), p_price,
            nullif(btrim(p_notes), ''), coalesce(p_priority, 2))
    returning wl_items.id into v;
  else
    update wl_items i
       set recipient_id = p_recipient, title = btrim(p_title), url = nullif(btrim(p_url), ''),
           price = p_price, notes = nullif(btrim(p_notes), ''), priority = coalesce(p_priority, 2)
     where i.id = p_id and i.added_by_id = p_viewer and not i.archived
    returning i.id into v;
    if v is null then raise exception 'not_allowed'; end if;
  end if;
  return v;
end $$;

-- Removing an item someone already claimed keeps it on the claimer's
-- shopping list, marked as removed, so nobody buys something by mistake.
create or replace function public.wl_delete_item(p_code text, p_viewer uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  perform wl_check(p_code, p_viewer);
  if not exists (select 1 from wl_items i where i.id = p_id and i.added_by_id = p_viewer) then
    raise exception 'not_allowed';
  end if;
  select i.claimed_by_id into c from wl_items i where i.id = p_id;
  if c is not null and c <> p_viewer then
    update wl_items i set archived = true where i.id = p_id;
  else
    delete from wl_items i where i.id = p_id;
  end if;
end $$;

create or replace function public.wl_claim(p_code text, p_viewer uuid, p_id uuid, p_claim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform wl_check(p_code, p_viewer);
  if p_claim then
    update wl_items i set claimed_by_id = p_viewer
     where i.id = p_id and i.recipient_id <> p_viewer and i.claimed_by_id is null and not i.archived;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'already_claimed'; end if;
  else
    delete from wl_items i where i.id = p_id and i.claimed_by_id = p_viewer and i.archived;
    update wl_items i set claimed_by_id = null, purchased = false
     where i.id = p_id and i.claimed_by_id = p_viewer;
  end if;
end $$;

create or replace function public.wl_set_purchased(p_code text, p_viewer uuid, p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform wl_check(p_code, p_viewer);
  update wl_items i set purchased = p_value where i.id = p_id and i.claimed_by_id = p_viewer;
end $$;

grant execute on function
  public.wl_login(text),
  public.wl_people(text),
  public.wl_add_person(text, text),
  public.wl_items(text, uuid),
  public.wl_save_item(text, uuid, uuid, uuid, text, text, numeric, text, int),
  public.wl_delete_item(text, uuid, uuid),
  public.wl_claim(text, uuid, uuid, boolean),
  public.wl_set_purchased(text, uuid, uuid, boolean)
to anon;

-- Your family code: share it with family only. CHANGE 'change-me' before running.
insert into public.wl_config (key, value) values ('family_code', 'change-me')
on conflict (key) do update set value = excluded.value;
