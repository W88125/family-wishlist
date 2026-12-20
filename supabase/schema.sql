-- Family wishlist database (version 2)
-- Run once in Supabase: SQL Editor -> New query -> paste this whole file -> Run.
-- Before running, change the family code on the LAST line.
--
-- How access works
--  * People sign in with an email link (Supabase Auth). The first time, they
--    type the family code and pick or create their name ("join").
--  * Tables are locked (row level security, no policies). The website only
--    talks to the wl_* functions below, which check who is asking.
--  * Surprises are kept in the database: you never see who claimed or chipped
--    in on your gifts, nor ideas that others added for you, until the gift has
--    been given (then it shows in the shared history).
--  * Family members without email (kids, grandparents) are "managed" people:
--    anyone in the family can edit their profile and list.


-- ---------- tables ----------
create table if not exists public.wl_config (
  key   text primary key,
  value jsonb not null
);

create table if not exists public.wl_people (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid unique references auth.users(id) on delete set null,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  birthday   date,
  city       text check (city is null or char_length(city) <= 60),
  age_group  text check (age_group is null or age_group in ('baby','kid','teen','adult','senior')),
  interests  text[] not null default '{}',
  sizes      text check (sizes is null or char_length(sizes) <= 200),
  dislikes   text check (dislikes is null or char_length(dislikes) <= 300),
  budget     numeric(10,2) check (budget is null or budget >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists wl_people_name_key on public.wl_people (lower(btrim(name)));

create table if not exists public.wl_occasions (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  date       date not null,
  person_id  uuid references public.wl_people(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.wl_items (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid references public.wl_people(id) on delete cascade,      -- null = open idea pool
  added_by_id   uuid not null references public.wl_people(id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 120),
  url           text check (url is null or (url ~* '^https?://' and char_length(url) <= 1000)),
  image_url     text check (image_url is null or (image_url ~* '^https://' and char_length(image_url) <= 1000)),
  price         numeric(10,2) check (price is null or price >= 0),
  notes         text check (notes is null or char_length(notes) <= 500),
  priority      smallint not null default 2 check (priority between 1 and 3),
  tags          text[] not null default '{}',
  shop          text check (shop is null or char_length(shop) <= 60),
  city          text check (city is null or char_length(city) <= 60),
  occasion_id   uuid references public.wl_occasions(id) on delete set null,
  claimed_by_id uuid references public.wl_people(id) on delete set null,
  purchased     boolean not null default false,
  archived      boolean not null default false,
  given_at      date,
  given_by_id   uuid references public.wl_people(id) on delete set null,
  created_at    timestamptz not null default now()
);

create table if not exists public.wl_contrib (
  item_id    uuid not null references public.wl_items(id) on delete cascade,
  person_id  uuid not null references public.wl_people(id) on delete cascade,
  amount     numeric(10,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  primary key (item_id, person_id)
);

create table if not exists public.wl_ai_usage (
  person_id uuid not null references public.wl_people(id) on delete cascade,
  day       date not null default current_date,
  n         int not null default 0,
  primary key (person_id, day)
);

alter table public.wl_config    enable row level security;
alter table public.wl_people    enable row level security;
alter table public.wl_occasions enable row level security;
alter table public.wl_items     enable row level security;
alter table public.wl_contrib   enable row level security;
alter table public.wl_ai_usage  enable row level security;
revoke all on public.wl_config, public.wl_people, public.wl_occasions, public.wl_items,
              public.wl_contrib, public.wl_ai_usage from anon, authenticated;

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "wl members upload photos" on storage.objects;
create policy "wl members upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'gift-photos'
              and exists (select 1 from public.wl_people p where p.user_id = auth.uid()));

-- ---------- helpers (not callable from the website) ----------
create or replace function public.wl_viewer()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select p.id into v from wl_people p where p.user_id = auth.uid();
  if v is null then raise exception 'not_joined'; end if;
  return v;
end $$;

-- true when the person may edit this profile/list: themselves, or a managed person (no account)
create or replace function public.wl_can_manage(p_person uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_people p where p.id = p_person and (p.user_id = auth.uid() or p.user_id is null));
$$;

revoke execute on function public.wl_viewer() from public, anon, authenticated;
revoke execute on function public.wl_can_manage(uuid) from public, anon, authenticated;

-- ---------- joining ----------
create or replace function public.wl_join(p_code text, p_person uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; n text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select p.id into v from wl_people p where p.user_id = auth.uid();
  if v is not null then return v; end if;
  if not exists (select 1 from wl_config c where c.key = 'family_code' and c.value = to_jsonb(p_code)) then
    perform pg_sleep(1);
    raise exception 'bad_code';
  end if;
  if p_person is null and n <> '' then
    select p.id into p_person from wl_people p where lower(btrim(p.name)) = lower(n);
  end if;
  if p_person is not null then
    update wl_people p set user_id = auth.uid() where p.id = p_person and p.user_id is null returning p.id into v;
    if v is null then raise exception 'name_taken'; end if;
    return v;
  end if;
  if n = '' then raise exception 'name_required'; end if;
  insert into wl_people (name, user_id) values (n, auth.uid()) returning id into v;
  return v;
end $$;

-- people who have not linked an account yet, so a newcomer can pick their name
create or replace function public.wl_unlinked_people(p_code text)
returns table (id uuid, name text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not exists (select 1 from wl_config c where c.key = 'family_code' and c.value = to_jsonb(p_code)) then
    perform pg_sleep(1);
    raise exception 'bad_code';
  end if;
  return query select p.id, p.name from wl_people p where p.user_id is null order by lower(p.name);
end $$;

-- ---------- everything the page needs, with the surprise rules applied ----------
create or replace function public.wl_state()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  return jsonb_build_object(
    'me', me,
    'config', coalesce((select jsonb_object_agg(c.key, c.value) from wl_config c where c.key <> 'family_code'), '{}'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'linked', p.user_id is not null, 'birthday', p.birthday, 'city', p.city,
        'age_group', p.age_group, 'interests', p.interests, 'sizes', p.sizes, 'dislikes', p.dislikes, 'budget', p.budget)
        order by lower(p.name)) from wl_people p), '[]'::jsonb),
    'occasions', coalesce((select jsonb_agg(to_jsonb(o) order by o.date) from wl_occasions o), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(
        jsonb_build_object(
          'id', i.id, 'recipient_id', i.recipient_id, 'added_by_id', i.added_by_id, 'title', i.title, 'url', i.url,
          'image_url', i.image_url, 'price', i.price, 'notes', i.notes, 'priority', i.priority, 'tags', i.tags,
          'shop', i.shop, 'city', i.city, 'occasion_id', i.occasion_id, 'archived', i.archived,
          'given_at', i.given_at, 'created_at', i.created_at,
          'given_by_id', case when i.given_at is not null then i.given_by_id end,
          'claimed_by_id', case when i.recipient_id = me and i.given_at is null then null else i.claimed_by_id end,
          'purchased', case when i.recipient_id = me and i.given_at is null then false else i.purchased end,
          'contributions', case when i.recipient_id = me and i.given_at is null then '[]'::jsonb else
             coalesce((select jsonb_agg(jsonb_build_object('person_id', c.person_id, 'amount', c.amount) order by c.created_at)
                         from wl_contrib c where c.item_id = i.id), '[]'::jsonb) end
        ) order by i.priority, i.created_at)
      from wl_items i
      where i.given_at is not null
         or (
              not (coalesce(i.recipient_id = me, false) and i.added_by_id <> me)
              and (not i.archived or i.claimed_by_id = me
                   or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me))
            )), '[]'::jsonb)
  );
end $$;

-- ---------- profiles ----------
create or replace function public.wl_add_member(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; n text := btrim(p_name);
begin
  perform wl_viewer();
  if exists (select 1 from wl_people p where lower(btrim(p.name)) = lower(n)) then raise exception 'name_taken'; end if;
  insert into wl_people (name) values (n) returning id into v;
  return v;
end $$;

create or replace function public.wl_save_profile(
  p_person uuid, p_name text, p_birthday date, p_city text, p_age_group text,
  p_interests text[], p_sizes text, p_dislikes text, p_budget numeric
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform wl_viewer();
  if not wl_can_manage(p_person) then raise exception 'not_allowed'; end if;
  update wl_people p set
    name = btrim(p_name), birthday = p_birthday, city = nullif(btrim(p_city), ''),
    age_group = nullif(p_age_group, ''), interests = coalesce(p_interests, '{}'),
    sizes = nullif(btrim(p_sizes), ''), dislikes = nullif(btrim(p_dislikes), ''), budget = p_budget
  where p.id = p_person;
end $$;

-- ---------- items ----------
create or replace function public.wl_save_item(
  p_id uuid, p_recipient uuid, p_title text, p_url text, p_image_url text, p_price numeric,
  p_notes text, p_priority int, p_tags text[], p_shop text, p_city text, p_occasion uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  if p_id is null then
    insert into wl_items (recipient_id, added_by_id, title, url, image_url, price, notes, priority, tags, shop, city, occasion_id)
    values (p_recipient, me, btrim(p_title), nullif(btrim(p_url), ''), nullif(btrim(p_image_url), ''), p_price,
            nullif(btrim(p_notes), ''), coalesce(p_priority, 2), coalesce(p_tags, '{}'),
            nullif(btrim(p_shop), ''), nullif(btrim(p_city), ''), p_occasion)
    returning id into v;
  else
    update wl_items i set
      recipient_id = p_recipient, title = btrim(p_title), url = nullif(btrim(p_url), ''),
      image_url = nullif(btrim(p_image_url), ''), price = p_price, notes = nullif(btrim(p_notes), ''),
      priority = coalesce(p_priority, 2), tags = coalesce(p_tags, '{}'), shop = nullif(btrim(p_shop), ''),
      city = nullif(btrim(p_city), ''), occasion_id = p_occasion
    where i.id = p_id and i.added_by_id = me and not i.archived and i.given_at is null
    returning i.id into v;
    if v is null then raise exception 'not_allowed'; end if;
  end if;
  return v;
end $$;

-- gift matching: anyone can hand an open idea to a person (it then becomes a surprise for them)
create or replace function public.wl_assign(p_id uuid, p_recipient uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  update wl_items i set recipient_id = p_recipient
   where i.id = p_id and i.recipient_id is null and i.given_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- removing something already claimed or funded keeps it, marked removed, for those people
create or replace function public.wl_delete_item(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); it wl_items%rowtype;
begin
  select * into it from wl_items i where i.id = p_id;
  if it.id is null or not (it.added_by_id = me or (it.given_at is not null and it.given_by_id = me)) then
    raise exception 'not_allowed';
  end if;
  if it.given_at is null and (
       (it.claimed_by_id is not null and it.claimed_by_id <> me)
       or exists (select 1 from wl_contrib c where c.item_id = p_id and c.person_id <> me)) then
    update wl_items i set archived = true where i.id = p_id;
  else
    delete from wl_items i where i.id = p_id;
  end if;
end $$;

create or replace function public.wl_claim(p_id uuid, p_claim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  if p_claim then
    update wl_items i set claimed_by_id = me
     where i.id = p_id and i.recipient_id is not null and i.recipient_id <> me and i.claimed_by_id is null
       and not i.archived and i.given_at is null
       and not exists (select 1 from wl_contrib c where c.item_id = i.id);
    get diagnostics n = row_count;
    if n = 0 then raise exception 'already_claimed'; end if;
  else
    delete from wl_items i where i.id = p_id and i.claimed_by_id = me and i.archived;
    update wl_items i set claimed_by_id = null, purchased = false
     where i.id = p_id and i.claimed_by_id = me and i.given_at is null;
  end if;
end $$;

-- group gifts: chip in an amount (0 or null takes your share back out)
create or replace function public.wl_contribute(p_id uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); it wl_items%rowtype;
begin
  select * into it from wl_items i where i.id = p_id;
  if p_amount is null or p_amount <= 0 then
    delete from wl_contrib c where c.item_id = p_id and c.person_id = me;
    if it.archived and not exists (select 1 from wl_contrib c where c.item_id = p_id) then
      delete from wl_items i where i.id = p_id;
    end if;
    return;
  end if;
  if it.id is null or it.recipient_id is null or it.recipient_id = me or it.claimed_by_id is not null
     or it.archived or it.given_at is not null then
    raise exception 'already_claimed';
  end if;
  insert into wl_contrib (item_id, person_id, amount) values (p_id, me, p_amount)
  on conflict (item_id, person_id) do update set amount = excluded.amount;
end $$;

create or replace function public.wl_set_purchased(p_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  update wl_items i set purchased = p_value
   where i.id = p_id and (i.claimed_by_id = me or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me));
end $$;

-- after the occasion: move the gift to the shared history
create or replace function public.wl_mark_given(p_id uuid, p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  update wl_items i set given_at = coalesce(p_date, current_date), given_by_id = me, purchased = true, archived = false
   where i.id = p_id and i.given_at is null and i.recipient_id is not null
     and (i.claimed_by_id = me or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- record a gift from before the app existed
create or replace function public.wl_add_history(p_recipient uuid, p_title text, p_given_at date, p_giver uuid, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  insert into wl_items (recipient_id, added_by_id, title, notes, given_at, given_by_id, purchased)
  values (p_recipient, me, btrim(p_title), nullif(btrim(p_notes), ''), coalesce(p_given_at, current_date), coalesce(p_giver, me), true)
  returning id into v;
  return v;
end $$;

-- ---------- occasions and family settings ----------
create or replace function public.wl_save_occasion(p_id uuid, p_name text, p_date date, p_person uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  if p_id is null then
    insert into wl_occasions (name, date, person_id) values (btrim(p_name), p_date, p_person) returning id into v;
  else
    update wl_occasions o set name = btrim(p_name), date = p_date, person_id = p_person where o.id = p_id returning o.id into v;
  end if;
  return v;
end $$;

create or replace function public.wl_delete_occasion(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform wl_viewer();
  delete from wl_occasions o where o.id = p_id;
end $$;

create or replace function public.wl_save_settings(p_platforms jsonb, p_cities jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform wl_viewer();
  if jsonb_typeof(p_platforms) <> 'array' or jsonb_typeof(p_cities) <> 'array'
     or jsonb_array_length(p_platforms) > 40 or jsonb_array_length(p_cities) > 30 then
    raise exception 'bad_settings';
  end if;
  insert into wl_config (key, value) values ('platforms', p_platforms), ('cities', p_cities)
  on conflict (key) do update set value = excluded.value;
end $$;

-- ---------- AI recommendations (used by the "recommend" edge function) ----------
-- Counts one AI request for the caller; refuses past 25 a day per person.
create or replace function public.wl_ai_tick()
returns boolean language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); cnt int;
begin
  insert into wl_ai_usage (person_id, day, n) values (me, current_date, 1)
  on conflict (person_id, day) do update set n = wl_ai_usage.n + 1
  returning wl_ai_usage.n into cnt;
  return cnt <= 25;
end $$;

-- ---------- permissions ----------
-- Supabase lets the public key run new functions by default: close them all,
-- then open only what signed-in family members need.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'wl\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

grant execute on function
  public.wl_join(text, uuid, text),
  public.wl_unlinked_people(text),
  public.wl_state(),
  public.wl_add_member(text),
  public.wl_save_profile(uuid, text, date, text, text, text[], text, text, numeric),
  public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid),
  public.wl_assign(uuid, uuid),
  public.wl_delete_item(uuid),
  public.wl_claim(uuid, boolean),
  public.wl_contribute(uuid, numeric),
  public.wl_set_purchased(uuid, boolean),
  public.wl_mark_given(uuid, date),
  public.wl_add_history(uuid, text, date, uuid, text),
  public.wl_save_occasion(uuid, text, date, uuid),
  public.wl_delete_occasion(uuid),
  public.wl_save_settings(jsonb, jsonb),
  public.wl_ai_tick()
to authenticated;

-- ---------- starting settings ----------
insert into public.wl_config (key, value) values
  ('platforms', '["amazon","etsy","fnac","vinted","decathlon","local"]'),
  ('cities', '["Paris"]')
on conflict (key) do nothing;

-- Your family code: share it with family only. Replace change-me below with your own code before running.
insert into public.wl_config (key, value) values ('family_code', to_jsonb('change-me'::text))
on conflict (key) do update set value = excluded.value;
