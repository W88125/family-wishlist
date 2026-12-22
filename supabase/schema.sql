-- Family wishlist database (version 11)
-- Run in Supabase (safe to run again, it keeps your data): SQL Editor -> New query -> paste this whole file -> Run.
-- Before the first run, change the family code near the end (it becomes the code of the first group).
--
-- How access works
--  * No email. Each device gets an anonymous Supabase session (turn on
--    "Allow anonymous sign-ins" in Authentication), then unlocks one person with
--    the family code, their name and their 4-digit PIN.
--  * Wrong guesses are limited: 10 codes an hour per session, and 5 PINs per
--    person before a 15 minute pause.
--  * Tables are locked (row level security, no policies). The website only
--    talks to the wl_* functions below, which check who is asking.
--  * Surprises are kept in the database: you never see who claimed or chipped
--    in on your gifts, nor ideas that others added for you, until the gift has
--    been given (then it shows in the shared history).
--  * Each idea is private or visible. For someone else: private hides it from that
--    person. On your own list or among open ideas: private means only you see it.
--    An idea for someone else can also be "only me" (version 9): nobody else sees it.
--  * Family members who have not joined (kids, grandparents) are "managed":
--    anyone who shares a group with them can edit their profile and list.
--  * A gift can be for several people at once (version 11), such as one present for a
--    couple: each of them is kept from the surprise, exactly like the main person.
--  * Groups (version 8): the family is the first group; anyone can create more
--    (friends, colleagues), each with its own code. You only see people you share
--    a group with. Each person chooses, group by group, whether that group sees
--    their list, and each idea can be narrowed to some groups.


-- ---------- tables ----------
create table if not exists public.wl_config (
  key   text primary key,
  value jsonb not null
);

create table if not exists public.wl_people (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  birthday   date,
  city       text check (city is null or char_length(city) <= 60),
  age_group  text check (age_group is null or age_group in ('baby','kid','teen','adult','senior')),
  interests  text[] not null default '{}',
  sizes      text check (sizes is null or char_length(sizes) <= 200),
  dislikes   text check (dislikes is null or char_length(dislikes) <= 300),
  budget     numeric(10,2) check (budget is null or budget >= 0),
  joined     boolean not null default false,     -- has signed in at least once
  pin_hash   text,                               -- null = chooses a PIN at the next sign-in
  pin_fails  int not null default 0,
  pin_locked_until timestamptz,
  created_at timestamptz not null default now()
);
-- upgrade from version 2 (email sign-in)
alter table public.wl_people add column if not exists joined boolean not null default false;
alter table public.wl_people add column if not exists pin_hash text;
alter table public.wl_people add column if not exists pin_fails int not null default 0;
alter table public.wl_people add column if not exists pin_locked_until timestamptz;
-- suggestions this person already owns (version 7), by English name
alter table public.wl_people add column if not exists owned_ideas text[] not null default '{}';
drop policy if exists "wl members upload photos" on storage.objects;
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'wl_people' and column_name = 'user_id') then
    execute 'update public.wl_people set joined = true where user_id is not null';
    execute 'alter table public.wl_people drop column user_id';
  end if;
end $$;
drop function if exists public.wl_join(text, uuid, text);
drop function if exists public.wl_unlinked_people(text);

-- which person each device is signed in as
create table if not exists public.wl_sessions (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  person_id  uuid not null references public.wl_people(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- wrong family codes, counted per session
create table if not exists public.wl_tries (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  fails        int not null default 0,
  locked_until timestamptz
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

-- private / visible (added in version 4; older ideas keep behaving as before)
do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'wl_items' and column_name = 'visible') then
    alter table public.wl_items add column visible boolean not null default true;
    update public.wl_items set visible = false where recipient_id is not null and recipient_id <> added_by_id;
  end if;
end $$;
drop function if exists public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid);
drop function if exists public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid, boolean);
drop function if exists public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid, boolean, uuid[]);
drop function if exists public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid, boolean, uuid[], boolean);

-- ---------- groups (version 8) ----------
create table if not exists public.wl_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  code       text not null check (char_length(btrim(code)) between 1 and 100),
  open       boolean not null default true,     -- true: any member can add people; false: only admins
  created_by uuid references public.wl_people(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists wl_groups_code_key on public.wl_groups (lower(btrim(code)));
create table if not exists public.wl_members (
  group_id   uuid not null references public.wl_groups(id) on delete cascade,
  person_id  uuid not null references public.wl_people(id) on delete cascade,
  admin      boolean not null default false,
  show_list  boolean not null default true,     -- this group sees the person's list
  created_at timestamptz not null default now(),
  primary key (group_id, person_id)
);
create index if not exists wl_members_person on public.wl_members (person_id);
-- null: every group that sees the list; otherwise only these groups
alter table public.wl_items add column if not exists groups uuid[];
-- several givers: people buying it with whoever took it, and everyone who gave it (history)
alter table public.wl_items add column if not exists with_ids uuid[] not null default '{}';
alter table public.wl_items add column if not exists given_by_ids uuid[];
-- an idea for someone else that only its author sees (a note to self)
alter table public.wl_items add column if not exists only_me boolean not null default false;
-- a gift for several people (version 11): the others it is for, besides recipient_id
alter table public.wl_items add column if not exists also_for uuid[] not null default '{}';
-- sizes and preferences (version 10): a few known fields, each short text
alter table public.wl_people add column if not exists prefs jsonb not null default '{}';
alter table public.wl_people add column if not exists prefs_updated date;
alter table public.wl_people add column if not exists prefs_snooze date;
update public.wl_items set given_by_ids = array[given_by_id] where given_by_ids is null and given_by_id is not null;

-- bug reports and ideas for the site, read by the admins of the first group
create table if not exists public.wl_feedback (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid references public.wl_people(id) on delete set null,
  kind       text not null check (kind in ('bug', 'idea')),
  body       text not null check (char_length(btrim(body)) between 3 and 2000),
  page       text check (page is null or char_length(page) <= 60),
  device     text check (device is null or char_length(device) <= 200),
  status     text not null default 'new' check (status in ('new', 'planned', 'done', 'no')),
  reply      text check (reply is null or char_length(reply) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.wl_contrib (
  item_id    uuid not null references public.wl_items(id) on delete cascade,
  person_id  uuid not null references public.wl_people(id) on delete cascade,
  amount     numeric(10,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  primary key (item_id, person_id)
);

-- book and comic series (version 5): one row per series, volumes kept as numbers
create table if not exists public.wl_series (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.wl_people(id) on delete cascade,      -- whose collection
  added_by_id uuid not null references public.wl_people(id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 100),
  url         text check (url is null or (url ~* '^https?://' and char_length(url) <= 1000)),
  image_url   text check (image_url is null or (image_url ~* '^https://' and char_length(image_url) <= 1000)),
  price       numeric(10,2) check (price is null or price >= 0),                    -- for one volume
  notes       text check (notes is null or char_length(notes) <= 500),
  total       int not null check (total between 1 and 500),                         -- volumes published so far
  running     boolean not null default false,                                       -- more volumes to come
  owned       int[] not null default '{}',
  ordered     int[] not null default '{}',
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
-- author (added in version 6)
alter table public.wl_series add column if not exists author text check (author is null or char_length(author) <= 100);
drop function if exists public.wl_save_series(uuid, uuid, text, text, text, numeric, text, int, boolean, int[], int[]);
-- volumes somebody is giving; never shown to the collector
create table if not exists public.wl_series_gifts (
  series_id  uuid not null references public.wl_series(id) on delete cascade,
  volume     int not null,
  person_id  uuid not null references public.wl_people(id) on delete cascade,
  purchased  boolean not null default false,
  primary key (series_id, volume)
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
alter table public.wl_sessions  enable row level security;
alter table public.wl_tries     enable row level security;
alter table public.wl_series    enable row level security;
alter table public.wl_series_gifts enable row level security;
alter table public.wl_groups    enable row level security;
alter table public.wl_members   enable row level security;
alter table public.wl_feedback  enable row level security;
revoke all on public.wl_config, public.wl_people, public.wl_occasions, public.wl_items,
              public.wl_contrib, public.wl_ai_usage, public.wl_sessions, public.wl_tries,
              public.wl_series, public.wl_series_gifts from anon, authenticated;

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- ---------- helpers (not callable from the website) ----------
create or replace function public.wl_viewer()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select s.person_id into v from wl_sessions s where s.user_id = auth.uid();
  if v is null then raise exception 'not_joined'; end if;
  return v;
end $$;

-- people who share at least one group with p_me (p_me included)
create or replace function public.wl_circle(p_me uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p_me union
  select b.person_id from wl_members a join wl_members b on b.group_id = a.group_id where a.person_id = p_me;
$$;
create or replace function public.wl_in_circle(p_me uuid, p_person uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_person = p_me or exists (select 1 from wl_members a join wl_members b on b.group_id = a.group_id
    where a.person_id = p_me and b.person_id = p_person);
$$;
-- p_me sees p_person's list through at least one group (restricted to p_groups when given)
create or replace function public.wl_sees_list(p_me uuid, p_person uuid, p_groups uuid[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select p_person = p_me or exists (select 1 from wl_members a join wl_members b on b.group_id = a.group_id
    where a.person_id = p_me and b.person_id = p_person and b.show_list
      and (p_groups is null or a.group_id = any (p_groups)));
$$;
-- an idea reaches p_me: they take part in it, it is on their own list, or a group lets them see it
create or replace function public.wl_reaches(p_id uuid, p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_items i where i.id = p_id and (
    i.added_by_id = p_me or i.claimed_by_id = p_me or p_me = any (i.with_ids) or i.recipient_id = p_me or p_me = any (i.also_for)
    or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = p_me)
    or (i.recipient_id is not null and (not i.only_me or i.given_at is not null)
        and (wl_sees_list(p_me, i.recipient_id, i.groups) or exists (select 1 from unnest(i.also_for) x where wl_sees_list(p_me, x, i.groups))))
    or (i.recipient_id is null and exists (select 1 from wl_members a join wl_members b on b.group_id = a.group_id
          where a.person_id = p_me and b.person_id = i.added_by_id and (i.groups is null or a.group_id = any (i.groups))))));
$$;
-- keeps only the groups p_me belongs to; '{}' means every group (stored as null)
create or replace function public.wl_my_groups(p_me uuid, p_groups uuid[])
returns uuid[] language plpgsql stable security definer set search_path = public as $$
declare v uuid[];
begin
  if p_groups is null or cardinality(p_groups) = 0 then return null; end if;
  select array_agg(distinct m.group_id) into v from wl_members m where m.person_id = p_me and m.group_id = any (p_groups);
  if v is null then raise exception 'not_allowed'; end if;
  return v;
end $$;
-- admin, or a member of a group open to everyone
create or replace function public.wl_can_add(p_group uuid, p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_members m join wl_groups g on g.id = m.group_id
    where m.group_id = p_group and m.person_id = p_me and (m.admin or g.open));
$$;

-- true when the person may edit this profile/list: themselves, or a managed person (never joined)
create or replace function public.wl_can_manage(p_person uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_people p where p.id = p_person
    and (exists (select 1 from wl_sessions s where s.user_id = auth.uid() and s.person_id = p.id)
         or (not p.joined and exists (select 1 from wl_sessions s where s.user_id = auth.uid() and wl_in_circle(s.person_id, p.id)))));
$$;

-- used by the photo upload rule, which runs as the member and cannot read the tables itself
create or replace function public.wl_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_sessions s where s.user_id = auth.uid());
$$;
create policy "wl members upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'gift-photos' and public.wl_is_member());

revoke execute on function public.wl_viewer() from public, anon, authenticated;
revoke execute on function public.wl_can_manage(uuid) from public, anon, authenticated;

-- ---------- joining ----------
-- These return {"error": ...} instead of raising: an exception would undo the
-- count of wrong guesses.

-- null when the code is right
create or replace function public.wl_check_code(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare tr wl_tries%rowtype;
begin
  if auth.uid() is null then return 'not_signed_in'; end if;
  insert into wl_tries (user_id) values (auth.uid())
  on conflict (user_id) do update set fails = wl_tries.fails returning * into tr;   -- also locks the row
  if tr.locked_until > now() then return 'too_many'; end if;
  if exists (select 1 from wl_groups g where lower(btrim(g.code)) = lower(btrim(p_code))) then
    update wl_tries t set fails = 0, locked_until = null where t.user_id = auth.uid();
    return null;
  end if;
  update wl_tries t set
    fails = case when tr.fails >= 9 then 0 else tr.fails + 1 end,
    locked_until = case when tr.fails >= 9 then now() + interval '1 hour' end
  where t.user_id = auth.uid();
  return 'bad_code';
end $$;

-- names to choose from, once the code is right
create or replace function public.wl_names(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := wl_check_code(p_code);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  return jsonb_build_object('people', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'has_pin', p.pin_hash is not null) order by lower(p.name))
    from wl_people p join wl_members m on m.person_id = p.id join wl_groups g on g.id = m.group_id
    where lower(btrim(g.code)) = lower(btrim(p_code))), '[]'::jsonb));
end $$;

-- signs this device in as a person. Without a PIN yet, p_pin becomes their PIN.
create or replace function public.wl_join(p_code text, p_person uuid, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := wl_check_code(p_code); who wl_people%rowtype; n text := btrim(coalesce(p_name, '')); h text;
  grp uuid := (select g.id from wl_groups g where lower(btrim(g.code)) = lower(btrim(p_code)));
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then return jsonb_build_object('error', 'pin_format'); end if;
  if p_person is null then
    if n = '' then return jsonb_build_object('error', 'name_required'); end if;
    insert into wl_people (name) values (n) on conflict do nothing returning * into who;
    if who.id is null then return jsonb_build_object('error', 'name_taken'); end if;
    -- the first person in a group runs it
    insert into wl_members (group_id, person_id, admin)
    values (grp, who.id, not exists (select 1 from wl_members m where m.group_id = grp and m.admin));
  else
    select * into who from wl_people p where p.id = p_person
       and exists (select 1 from wl_members m where m.group_id = grp and m.person_id = p.id) for update;
    if who.id is null then return jsonb_build_object('error', 'not_allowed'); end if;
  end if;
  h := encode(sha256(convert_to(who.id::text || ':' || p_pin, 'UTF8')), 'hex');
  if who.pin_hash is not null then
    if who.pin_locked_until > now() then return jsonb_build_object('error', 'pin_locked'); end if;
    if who.pin_hash <> h then
      update wl_people p set
        pin_fails = case when who.pin_fails >= 4 then 0 else who.pin_fails + 1 end,
        pin_locked_until = case when who.pin_fails >= 4 then now() + interval '15 minutes' end
      where p.id = who.id;
      return jsonb_build_object('error', 'bad_pin');
    end if;
  end if;
  update wl_people p set pin_hash = h, joined = true, pin_fails = 0, pin_locked_until = null where p.id = who.id;
  insert into wl_sessions (user_id, person_id) values (auth.uid(), who.id)
  on conflict (user_id) do update set person_id = excluded.person_id, created_at = now();
  return jsonb_build_object('person', who.id);
end $$;

create or replace function public.wl_leave()
returns void language sql security definer set search_path = public as $$
  delete from wl_sessions s where s.user_id = auth.uid();
$$;

-- forgotten PIN: any member can clear it. The person is signed out everywhere and
-- chooses a new one, so a reset never goes unnoticed.
create or replace function public.wl_reset_pin(p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not wl_in_circle(wl_viewer(), p_person) then raise exception 'not_allowed'; end if;
  update wl_people p set pin_hash = null, pin_fails = 0, pin_locked_until = null where p.id = p_person;
  delete from wl_sessions s where s.person_id = p_person;
end $$;

-- ---------- everything the page needs, with the surprise rules applied ----------
create or replace function public.wl_state()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  return jsonb_build_object(
    'me', me,
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'open', g.open, 'created_by', g.created_by,
        'code', case when mine.admin or g.open then g.code end,
        'members', (select jsonb_agg(jsonb_build_object('id', m.person_id, 'admin', m.admin, 'show_list', m.show_list) order by m.created_at)
                      from wl_members m where m.group_id = g.id)
      ) order by g.created_at) from wl_groups g join wl_members mine on mine.group_id = g.id and mine.person_id = me), '[]'::jsonb),
    'config', coalesce((select jsonb_object_agg(c.key, c.value) from wl_config c where c.key <> 'family_code'), '{}'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'linked', p.joined, 'birthday', p.birthday, 'city', p.city,
        'age_group', p.age_group, 'interests', p.interests, 'sizes', p.sizes, 'dislikes', p.dislikes, 'budget', p.budget, 'owned_ideas', p.owned_ideas,
        'prefs', p.prefs, 'prefs_updated', p.prefs_updated, 'prefs_snooze', case when p.id = me then p.prefs_snooze end,
        'list_shown', wl_sees_list(me, p.id))
        order by lower(p.name)) from wl_people p where p.id in (select wl_circle(me))), '[]'::jsonb),
    'occasions', coalesce((select jsonb_agg(to_jsonb(o) order by o.date) from wl_occasions o
        where o.person_id is null or wl_in_circle(me, o.person_id)), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(
        jsonb_build_object(
          'id', i.id, 'recipient_id', i.recipient_id, 'also_for', i.also_for, 'added_by_id', i.added_by_id, 'title', i.title, 'url', i.url,
          'image_url', i.image_url, 'price', i.price, 'notes', i.notes, 'priority', i.priority, 'tags', i.tags,
          'shop', i.shop, 'city', i.city, 'occasion_id', i.occasion_id, 'archived', i.archived, 'visible', i.visible,
          'only_me', i.only_me and i.added_by_id = me,
          'given_at', i.given_at, 'created_at', i.created_at, 'groups', i.groups,
          'given_by_id', case when i.given_at is not null then i.given_by_id end,
          'given_by_ids', case when i.given_at is not null then coalesce(i.given_by_ids, array_remove(array[i.given_by_id], null)) end,
          'with_ids', case when (i.recipient_id = me or me = any (i.also_for)) and i.given_at is null then '{}'::uuid[] else i.with_ids end,
          'claimed_by_id', case when (i.recipient_id = me or me = any (i.also_for)) and i.given_at is null then null else i.claimed_by_id end,
          'purchased', case when (i.recipient_id = me or me = any (i.also_for)) and i.given_at is null then false else i.purchased end,
          'contributions', case when (i.recipient_id = me or me = any (i.also_for)) and i.given_at is null then '[]'::jsonb else
             coalesce((select jsonb_agg(jsonb_build_object('person_id', c.person_id, 'amount', c.amount) order by c.created_at)
                         from wl_contrib c where c.item_id = i.id), '[]'::jsonb) end
        ) order by i.priority, i.created_at)
      from wl_items i
      where wl_reaches(i.id, me) and (i.given_at is not null
         or (
              (i.added_by_id = me or i.claimed_by_id = me or me = any (i.with_ids)
               or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me)
               or i.visible
               or (i.recipient_id is not null and i.recipient_id <> me and not me = any (i.also_for) and i.recipient_id <> i.added_by_id))
              and (not i.archived or i.claimed_by_id = me or me = any (i.with_ids)
                   or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me))
            ))), '[]'::jsonb),
    'series', coalesce((select jsonb_agg(
        jsonb_build_object(
          'id', s.id, 'person_id', s.person_id, 'added_by_id', s.added_by_id, 'title', s.title, 'author', s.author, 'url', s.url,
          'image_url', s.image_url, 'price', s.price, 'notes', s.notes, 'total', s.total, 'running', s.running,
          'owned', s.owned, 'ordered', s.ordered, 'archived', s.archived,
          'gifts', case when s.person_id = me then '[]'::jsonb else
             coalesce((select jsonb_agg(jsonb_build_object('volume', g.volume, 'person_id', g.person_id, 'purchased', g.purchased) order by g.volume)
                         from wl_series_gifts g where g.series_id = s.id), '[]'::jsonb) end
        ) order by lower(s.title))
      from wl_series s
      where (not s.archived and (s.added_by_id = me or wl_sees_list(me, s.person_id)))
         or (s.person_id <> me and exists (select 1 from wl_series_gifts g where g.series_id = s.id and g.person_id = me))), '[]'::jsonb)
  );
end $$;

-- ---------- profiles ----------
-- a new person who has not joined (kids, grandparents), added to a group
-- (by default the oldest group the caller may add people to)
create or replace function public.wl_add_member(p_name text, p_group uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid; n text := btrim(p_name);
  grp uuid := coalesce(p_group, (select m.group_id from wl_members m join wl_groups g on g.id = m.group_id
                                  where m.person_id = me and (m.admin or g.open) order by g.created_at limit 1));
begin
  if grp is null or not wl_can_add(grp, me) then raise exception 'not_allowed'; end if;
  if exists (select 1 from wl_people p where lower(btrim(p.name)) = lower(n)) then raise exception 'name_taken'; end if;
  insert into wl_people (name) values (n) returning id into v;
  insert into wl_members (group_id, person_id) values (grp, v);
  return v;
end $$;
drop function if exists public.wl_add_member(text);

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

-- sizes and preferences: only the known fields are kept, trimmed and short
create or replace function public.wl_save_prefs(p_person uuid, p_prefs jsonb, p_sizes text, p_dislikes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform wl_viewer();
  if not wl_can_manage(p_person) then raise exception 'not_allowed'; end if;
  update wl_people p set
    prefs = coalesce((select jsonb_object_agg(e.key, left(btrim(e.value), case when e.key in ('loves', 'diet') then 200 else 40 end))
      from jsonb_each_text(case when jsonb_typeof(p_prefs) = 'object' then p_prefs else '{}' end) e
      where e.key in ('top', 'bottom', 'shoes', 'dress', 'ring', 'hat', 'kids', 'colours', 'loves', 'diet') and btrim(e.value) <> ''), '{}'),
    sizes = left(nullif(btrim(p_sizes), ''), 200), dislikes = left(nullif(btrim(p_dislikes), ''), 300),
    prefs_updated = current_date, prefs_snooze = null
  where p.id = p_person;
end $$;

-- "remind me later" for your own sizes and preferences
create or replace function public.wl_prefs_later(p_days int)
returns void language plpgsql security definer set search_path = public as $$
begin
  update wl_people p set prefs_snooze = current_date + greatest(1, least(coalesce(p_days, 7), 400)) where p.id = wl_viewer();
end $$;

-- any member can say a person already owns a suggested idea, or undo it
create or replace function public.wl_idea_owned(p_person uuid, p_idea text, p_owned boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_idea, ''));
begin
  if char_length(v) not between 1 and 120 or not wl_in_circle(wl_viewer(), p_person) then raise exception 'not_allowed'; end if;
  update wl_people p set owned_ideas = case when p_owned and cardinality(p.owned_ideas) < 300
      then array_append(array_remove(p.owned_ideas, v), v) else array_remove(p.owned_ideas, v) end
  where p.id = p_person;
end $$;

-- ---------- items ----------
create or replace function public.wl_save_item(
  p_id uuid, p_recipient uuid, p_title text, p_url text, p_image_url text, p_price numeric,
  p_notes text, p_priority int, p_tags text[], p_shop text, p_city text, p_occasion uuid,
  p_visible boolean default null,     -- null: keep it as it is, or the usual default for a new idea
  p_groups uuid[] default null,       -- null: keep; '{}': every group; otherwise only these groups
  p_only_me boolean default null,     -- for someone else: only the author sees it (null: keep)
  p_also uuid[] default null          -- the others it is also for (null: keep; '{}': only the main person)
) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid; gs uuid[] := wl_my_groups(me, p_groups); al uuid[];
begin
  if p_recipient is not null and not wl_sees_list(me, p_recipient) then raise exception 'not_allowed'; end if;
  if p_also is not null then
    select coalesce(array_agg(x order by o), '{}') into al from (select distinct on (x) x, o from unnest(p_also) with ordinality u(x, o)
      where x is not null and x is distinct from p_recipient order by x, o) q;
    if p_recipient is null then al := '{}'; end if;
    if cardinality(al) > 10 or exists (select 1 from unnest(al) x where not wl_sees_list(me, x)) then raise exception 'not_allowed'; end if;
  end if;
  if p_id is null then
    insert into wl_items (recipient_id, also_for, added_by_id, title, url, image_url, price, notes, priority, tags, shop, city, occasion_id, visible, groups, only_me)
    values (p_recipient, coalesce(al, '{}'), me, btrim(p_title), nullif(btrim(p_url), ''), nullif(btrim(p_image_url), ''), p_price,
            nullif(btrim(p_notes), ''), coalesce(p_priority, 2), coalesce(p_tags, '{}'),
            nullif(btrim(p_shop), ''), nullif(btrim(p_city), ''), p_occasion,
            coalesce(p_visible, p_recipient is null or p_recipient = me), gs,
            coalesce(p_only_me, false) and not coalesce(p_visible, false) and p_recipient is not null and p_recipient <> me)
    returning id into v;
  else
    update wl_items i set
      recipient_id = p_recipient, title = btrim(p_title), url = nullif(btrim(p_url), ''),
      also_for = case when p_recipient is null then '{}' when al is null then array_remove(i.also_for, p_recipient) else al end,
      image_url = nullif(btrim(p_image_url), ''), price = p_price, notes = nullif(btrim(p_notes), ''),
      priority = coalesce(p_priority, 2), tags = coalesce(p_tags, '{}'), shop = nullif(btrim(p_shop), ''),
      city = nullif(btrim(p_city), ''), occasion_id = p_occasion, visible = coalesce(p_visible, i.visible),
      groups = case when p_groups is null then i.groups else gs end,
      only_me = coalesce(p_only_me, i.only_me) and not coalesce(p_visible, i.visible) and p_recipient is not null and p_recipient <> me
    where i.id = p_id and i.added_by_id = me and not i.archived and i.given_at is null
      and (not coalesce(p_only_me, i.only_me) or (i.claimed_by_id is null and not exists (select 1 from wl_contrib c where c.item_id = i.id)))
    returning i.id into v;
    if v is null then raise exception 'not_allowed'; end if;
  end if;
  return v;
end $$;

create or replace function public.wl_set_visible(p_id uuid, p_visible boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  update wl_items i set visible = p_visible, only_me = i.only_me and not p_visible
   where i.id = p_id and i.added_by_id = me and i.given_at is null and not i.archived;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- who sees an idea: 'me' (only its author), 'givers' (everyone but the person it is for), 'all'
create or replace function public.wl_set_vis(p_id uuid, p_vis text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  if p_vis not in ('me', 'givers', 'all') then raise exception 'not_allowed'; end if;
  update wl_items i set visible = (p_vis = 'all'),
      only_me = (p_vis = 'me' and i.recipient_id is not null and i.recipient_id <> me)
   where i.id = p_id and i.added_by_id = me and i.given_at is null and not i.archived
     -- someone already taking part cannot be shut out
     and (p_vis <> 'me' or (i.claimed_by_id is null and not exists (select 1 from wl_contrib c where c.item_id = i.id)))
     -- 'givers' only means something for someone else's idea
     and (p_vis <> 'givers' or (i.recipient_id is not null and i.recipient_id <> me));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- gift matching: anyone can hand an open idea to a person (it then becomes a surprise for them)
create or replace function public.wl_assign(p_id uuid, p_recipient uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  if not wl_reaches(p_id, me) or not wl_sees_list(me, p_recipient) then raise exception 'not_allowed'; end if;
  -- a private open idea stays private (only its author) once given to someone
  update wl_items i set recipient_id = p_recipient, visible = (p_recipient = i.added_by_id),
      only_me = (not i.visible and p_recipient <> i.added_by_id)
   where i.id = p_id and i.recipient_id is null and i.given_at is null and (i.visible or i.added_by_id = me);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- removing something already claimed or funded keeps it, marked removed, for those people
create or replace function public.wl_delete_item(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); it wl_items%rowtype;
begin
  select * into it from wl_items i where i.id = p_id;
  if it.id is null or not (it.added_by_id = me or (it.given_at is not null and me = any (coalesce(it.given_by_ids, array[it.given_by_id])))) then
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
    if not wl_reaches(p_id, me) then raise exception 'not_allowed'; end if;
    update wl_items i set claimed_by_id = me
     where i.id = p_id and i.recipient_id is not null and i.recipient_id <> me and not me = any (i.also_for) and i.claimed_by_id is null
       and not i.archived and i.given_at is null
       and not exists (select 1 from wl_contrib c where c.item_id = i.id);
    get diagnostics n = row_count;
    if n = 0 then raise exception 'already_claimed'; end if;
  else
    -- someone buying it with others: they leave, the others keep it
    update wl_items i set with_ids = array_remove(i.with_ids, me) where i.id = p_id and me = any (i.with_ids) and i.given_at is null;
    update wl_items i set claimed_by_id = i.with_ids[1], with_ids = i.with_ids[2:]
     where i.id = p_id and i.claimed_by_id = me and cardinality(i.with_ids) > 0 and i.given_at is null;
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
  if it.id is null or not wl_reaches(p_id, me) then raise exception 'not_allowed'; end if;
  if it.recipient_id is null or it.recipient_id = me or me = any (it.also_for) or it.claimed_by_id is not null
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
   where i.id = p_id and (i.claimed_by_id = me or me = any (i.with_ids) or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me));
end $$;

-- whoever took a gift can add the people buying it with them (they must see that list too)
create or replace function public.wl_claim_with(p_id uuid, p_with uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); it wl_items%rowtype; v uuid[];
begin
  select * into it from wl_items i where i.id = p_id;
  if it.id is null or it.given_at is not null or it.archived or it.only_me or not (it.claimed_by_id = me or me = any (it.with_ids)) then raise exception 'not_allowed'; end if;
  select coalesce(array_agg(x order by o), '{}') into v from (select distinct on (x) x, o from unnest(coalesce(p_with, '{}')) with ordinality u(x, o)
   where x <> it.claimed_by_id and x <> it.recipient_id and not x = any (it.also_for) and wl_in_circle(me, x) and wl_sees_list(x, it.recipient_id) order by x, o) q;
  if cardinality(v) <> (select count(distinct x) from unnest(coalesce(p_with, '{}')) x where x <> it.claimed_by_id) or cardinality(v) > 20 then
    raise exception 'not_allowed';
  end if;
  update wl_items i set with_ids = v where i.id = p_id;
end $$;

-- the givers of a gift in the history: whoever recorded it, or one of its givers
create or replace function public.wl_set_givers(p_id uuid, p_givers uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); it wl_items%rowtype; v uuid[];
begin
  select * into it from wl_items i where i.id = p_id;
  if it.id is null or it.given_at is null
     or not (it.added_by_id = me or me = any (coalesce(it.given_by_ids, array[it.given_by_id]))) then raise exception 'not_allowed'; end if;
  select array_agg(x order by o) into v from (select distinct on (x) x, o from unnest(p_givers) with ordinality u(x, o)
    where wl_in_circle(me, x) and x <> it.recipient_id and not x = any (it.also_for) order by x, o) q;
  if v is null or cardinality(v) <> (select count(distinct x) from unnest(p_givers) x) or cardinality(v) > 20 then raise exception 'not_allowed'; end if;
  update wl_items i set given_by_ids = v, given_by_id = v[1] where i.id = p_id;
end $$;

-- after the occasion: move the gift to the shared history
-- everyone who bought it together or chipped in becomes a giver
create or replace function public.wl_mark_given(p_id uuid, p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  update wl_items i set given_at = coalesce(p_date, current_date), given_by_id = me, purchased = true, archived = false,
    given_by_ids = (select array_agg(x order by o) from (
        select distinct on (x) x, o from unnest(array[me, i.claimed_by_id] || i.with_ids
          || coalesce((select array_agg(c.person_id order by c.created_at) from wl_contrib c where c.item_id = i.id), '{}')) with ordinality u(x, o)
        where x is not null order by x, o) q)
   where i.id = p_id and i.given_at is null and i.recipient_id is not null
     and (i.claimed_by_id = me or me = any (i.with_ids) or exists (select 1 from wl_contrib c where c.item_id = i.id and c.person_id = me));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- record a gift from before the app existed
drop function if exists public.wl_add_history(uuid, text, date, uuid, text);
drop function if exists public.wl_add_history(uuid, text, date, uuid, text, uuid[]);
create or replace function public.wl_add_history(p_recipient uuid, p_title text, p_given_at date, p_giver uuid, p_notes text,
  p_givers uuid[] default null,      -- several givers; replaces p_giver when given
  p_also uuid[] default null)        -- the others it was also for
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid; g uuid[] := coalesce(nullif(p_givers, '{}'), array[coalesce(p_giver, me)]); al uuid[];
begin
  if not wl_in_circle(me, p_recipient) then raise exception 'not_allowed'; end if;
  select coalesce(array_agg(x order by o), '{}') into al from (select distinct on (x) x, o from unnest(coalesce(p_also, '{}')) with ordinality u(x, o)
    where x is not null and x <> p_recipient order by x, o) q;
  if cardinality(al) > 10 or exists (select 1 from unnest(al) x where not wl_in_circle(me, x)) then raise exception 'not_allowed'; end if;
  insert into wl_items (recipient_id, also_for, added_by_id, title, notes, given_at, given_by_id, purchased)
  values (p_recipient, al, me, btrim(p_title), nullif(btrim(p_notes), ''), coalesce(p_given_at, current_date), g[1], true)
  returning id into v;
  perform wl_set_givers(v, g);
  return v;
end $$;

-- ---------- book and comic series ----------
-- sorted, no doubles, only volumes that exist
create or replace function public.wl_volumes(p_list int[], p_total int, p_except int[] default '{}')
returns int[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct v order by v), '{}') from unnest(coalesce(p_list, '{}')) v
  where v between 1 and p_total and not (v = any (coalesce(p_except, '{}')));
$$;

-- the collector, whoever added the series, or anyone for a person who has not joined
create or replace function public.wl_can_edit_series(p_id uuid, p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_series s where s.id = p_id and not s.archived
    and (s.person_id = p_me or s.added_by_id = p_me or wl_can_manage(s.person_id)));
$$;

create or replace function public.wl_save_series(
  p_id uuid, p_person uuid, p_title text, p_url text, p_image_url text, p_price numeric, p_notes text,
  p_total int, p_running boolean, p_owned int[], p_ordered int[],
  p_author text default null      -- null: keep it as it is, '': none
) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid; o int[] := wl_volumes(p_owned, p_total);
begin
  if p_id is null then
    if not wl_sees_list(me, p_person) then raise exception 'not_allowed'; end if;
    insert into wl_series (person_id, added_by_id, title, author, url, image_url, price, notes, total, running, owned, ordered)
    values (p_person, me, btrim(p_title), nullif(btrim(p_author), ''), nullif(btrim(p_url), ''), nullif(btrim(p_image_url), ''), p_price,
            nullif(btrim(p_notes), ''), p_total, coalesce(p_running, false), o, wl_volumes(p_ordered, p_total, o))
    returning id into v;
  else
    if not wl_can_edit_series(p_id, me) then raise exception 'not_allowed'; end if;
    -- the collector stays the same: moving it would show them who reserved what
    update wl_series s set title = btrim(p_title), author = case when p_author is null then s.author else nullif(btrim(p_author), '') end, url = nullif(btrim(p_url), ''), image_url = nullif(btrim(p_image_url), ''),
      price = p_price, notes = nullif(btrim(p_notes), ''), total = p_total, running = coalesce(p_running, false),
      owned = o, ordered = wl_volumes(p_ordered, p_total, o)
    where s.id = p_id returning s.id into v;
  end if;
  return v;
end $$;

-- one volume: 'owned', 'ordered' or 'missing'
create or replace function public.wl_set_volume(p_id uuid, p_volume int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not wl_can_edit_series(p_id, me) or p_status is null or p_status not in ('owned', 'ordered', 'missing') then
    raise exception 'not_allowed';
  end if;
  update wl_series s set
    owned   = wl_volumes(case when p_status = 'owned'   then s.owned   || p_volume else array_remove(s.owned,   p_volume) end, s.total),
    ordered = wl_volumes(case when p_status = 'ordered' then s.ordered || p_volume else array_remove(s.ordered, p_volume) end, s.total)
  where s.id = p_id;
end $$;

-- removing a series somebody is buying for keeps it, marked removed, for them
create or replace function public.wl_delete_series(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not wl_can_edit_series(p_id, me) then raise exception 'not_allowed'; end if;
  if exists (select 1 from wl_series_gifts g where g.series_id = p_id and g.person_id <> me) then
    update wl_series s set archived = true where s.id = p_id;
  else
    delete from wl_series s where s.id = p_id;
  end if;
end $$;

create or replace function public.wl_claim_volume(p_id uuid, p_volume int, p_claim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  if p_claim then
    insert into wl_series_gifts (series_id, volume, person_id)
    select s.id, p_volume, me from wl_series s
     where s.id = p_id and s.person_id <> me and wl_sees_list(me, s.person_id) and not s.archived and p_volume between 1 and s.total
       and not (p_volume = any (s.owned)) and not (p_volume = any (s.ordered))
    on conflict do nothing;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'already_claimed'; end if;
  else
    delete from wl_series_gifts g where g.series_id = p_id and g.volume = p_volume and g.person_id = me;
    delete from wl_series s where s.id = p_id and s.archived
       and not exists (select 1 from wl_series_gifts g where g.series_id = s.id);
  end if;
end $$;

create or replace function public.wl_volume_purchased(p_id uuid, p_volume int, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  update wl_series_gifts g set purchased = p_value where g.series_id = p_id and g.volume = p_volume and g.person_id = me;
end $$;

-- offered: the volume joins the collection and the gift goes to the shared history
create or replace function public.wl_volume_given(p_id uuid, p_volume int, p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  delete from wl_series_gifts g where g.series_id = p_id and g.volume = p_volume and g.person_id = me;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
  insert into wl_items (recipient_id, added_by_id, title, image_url, price, given_at, given_by_id, given_by_ids, purchased)
  select s.person_id, me, btrim(s.title) || ' #' || p_volume, s.image_url, s.price, coalesce(p_date, current_date), me, array[me], true
    from wl_series s where s.id = p_id;
  update wl_series s set owned = wl_volumes(s.owned || p_volume, greatest(s.total, p_volume)),
    ordered = array_remove(s.ordered, p_volume), total = greatest(s.total, p_volume)
  where s.id = p_id;
  delete from wl_series s where s.id = p_id and s.archived
     and not exists (select 1 from wl_series_gifts g where g.series_id = s.id);
end $$;

-- ---------- occasions and family settings ----------
create or replace function public.wl_save_occasion(p_id uuid, p_name text, p_date date, p_person uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  if (p_person is not null and not wl_in_circle(me, p_person))
     or exists (select 1 from wl_occasions o where o.id = p_id and o.person_id is not null and not wl_in_circle(me, o.person_id)) then
    raise exception 'not_allowed';
  end if;
  if p_id is null then
    insert into wl_occasions (name, date, person_id) values (btrim(p_name), p_date, p_person) returning id into v;
  else
    update wl_occasions o set name = btrim(p_name), date = p_date, person_id = p_person where o.id = p_id returning o.id into v;
  end if;
  return v;
end $$;

create or replace function public.wl_delete_occasion(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  delete from wl_occasions o where o.id = p_id and (o.person_id is null or wl_in_circle(me, o.person_id));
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

-- ---------- groups ----------
-- codes: at least 6 characters, and no two groups share one
create or replace function public.wl_code_check(p_code text, p_group uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare c text := btrim(coalesce(p_code, ''));
begin
  if char_length(c) < 6 or char_length(c) > 100 then raise exception 'code_short'; end if;
  if exists (select 1 from wl_groups g where lower(btrim(g.code)) = lower(c) and g.id is distinct from p_group) then
    raise exception 'code_taken';
  end if;
  return c;
end $$;

create or replace function public.wl_create_group(p_name text, p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  if (select count(*) from wl_members m where m.person_id = me) >= 20 then raise exception 'too_many'; end if;
  insert into wl_groups (name, code, created_by) values (btrim(p_name), wl_code_check(p_code, null), me) returning id into v;
  insert into wl_members (group_id, person_id, admin) values (v, me, true);
  return v;
end $$;

-- admins only
create or replace function public.wl_save_group(p_id uuid, p_name text, p_code text, p_open boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not exists (select 1 from wl_members m where m.group_id = p_id and m.person_id = me and m.admin) then raise exception 'not_allowed'; end if;
  update wl_groups g set name = btrim(p_name), code = wl_code_check(p_code, p_id), open = coalesce(p_open, g.open) where g.id = p_id;
end $$;

-- ideas meant only for this group become visible to no group (never wider than intended)
create or replace function public.wl_delete_group(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not exists (select 1 from wl_members m where m.group_id = p_id and m.person_id = me and m.admin) then raise exception 'not_allowed'; end if;
  update wl_items i set groups = array_remove(i.groups, p_id) where p_id = any (i.groups);
  delete from wl_groups g where g.id = p_id;
end $$;

-- adds someone the caller already shares a group with
create or replace function public.wl_group_add(p_group uuid, p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not wl_can_add(p_group, me) or not wl_in_circle(me, p_person) then raise exception 'not_allowed'; end if;
  insert into wl_members (group_id, person_id) values (p_group, p_person) on conflict do nothing;
end $$;

-- admins remove anyone; everyone can leave. The last admin hands over to the oldest member;
-- an empty group is deleted.
create or replace function public.wl_group_remove(p_group uuid, p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not (p_person = me or exists (select 1 from wl_members m where m.group_id = p_group and m.person_id = me and m.admin)) then
    raise exception 'not_allowed';
  end if;
  delete from wl_members m where m.group_id = p_group and m.person_id = p_person;
  if not exists (select 1 from wl_members m where m.group_id = p_group) then
    update wl_items i set groups = array_remove(i.groups, p_group) where p_group = any (i.groups);
    delete from wl_groups g where g.id = p_group;
  elsif not exists (select 1 from wl_members m where m.group_id = p_group and m.admin) then
    update wl_members m set admin = true where (m.group_id, m.person_id) =
      (select m2.group_id, m2.person_id from wl_members m2 join wl_people p on p.id = m2.person_id
        where m2.group_id = p_group order by p.joined desc, m2.created_at limit 1);
  end if;
end $$;

create or replace function public.wl_group_admin(p_group uuid, p_person uuid, p_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer();
begin
  if not exists (select 1 from wl_members m where m.group_id = p_group and m.person_id = me and m.admin) then raise exception 'not_allowed'; end if;
  if not p_admin and not exists (select 1 from wl_members m where m.group_id = p_group and m.admin and m.person_id <> p_person) then
    raise exception 'last_admin';
  end if;
  update wl_members m set admin = p_admin where m.group_id = p_group and m.person_id = p_person;
end $$;

-- whether this group sees the person's list (yourself, or someone you manage)
create or replace function public.wl_group_show(p_group uuid, p_person uuid, p_show boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); n int;
begin
  if not wl_can_manage(p_person) or not wl_in_circle(me, p_person) then raise exception 'not_allowed'; end if;
  update wl_members m set show_list = coalesce(p_show, true) where m.group_id = p_group and m.person_id = p_person;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_allowed'; end if;
end $$;

-- joining another group with its code, once signed in. Returns {"group": id} or {"error": ...}
create or replace function public.wl_join_group(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); e text := wl_check_code(p_code); grp uuid;
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  select g.id into grp from wl_groups g where lower(btrim(g.code)) = lower(btrim(p_code));
  insert into wl_members (group_id, person_id) values (grp, me) on conflict do nothing;
  return jsonb_build_object('group', grp);
end $$;

-- ---------- bugs and ideas ----------
-- the people who look after the site: admins of the oldest group
create or replace function public.wl_site_admin(p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wl_members m where m.person_id = p_me and m.admin
    and m.group_id = (select g.id from wl_groups g order by g.created_at limit 1));
$$;

create or replace function public.wl_send_feedback(p_kind text, p_body text, p_page text, p_device text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := wl_viewer(); v uuid;
begin
  if (select count(*) from wl_feedback f where f.person_id = me and f.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many';
  end if;
  insert into wl_feedback (person_id, kind, body, page, device)
  values (me, p_kind, btrim(p_body), left(nullif(btrim(p_page), ''), 60), left(nullif(btrim(p_device), ''), 200))
  returning id into v;
  return v;
end $$;

-- your own requests, or all of them for the site admins
create or replace function public.wl_feedback_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := wl_viewer(); adm boolean := wl_site_admin(me);
begin
  return jsonb_build_object('admin', adm, 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', f.id, 'kind', f.kind, 'body', f.body, 'page', f.page, 'device', case when adm then f.device end,
      'status', f.status, 'reply', f.reply, 'created_at', f.created_at, 'mine', f.person_id = me,
      'author', case when adm then coalesce((select p.name from wl_people p where p.id = f.person_id), '?') end)
    order by f.created_at desc) from wl_feedback f where adm or f.person_id = me), '[]'::jsonb));
end $$;

create or replace function public.wl_feedback_status(p_id uuid, p_status text, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not wl_site_admin(wl_viewer()) then raise exception 'not_allowed'; end if;
  update wl_feedback f set status = p_status, reply = nullif(btrim(p_reply), '') where f.id = p_id;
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
  public.wl_is_member(),
  public.wl_names(text),
  public.wl_join(text, uuid, text, text),
  public.wl_leave(),
  public.wl_reset_pin(uuid),
  public.wl_state(),
  public.wl_add_member(text, uuid),
  public.wl_create_group(text, text),
  public.wl_save_group(uuid, text, text, boolean),
  public.wl_delete_group(uuid),
  public.wl_group_add(uuid, uuid),
  public.wl_group_remove(uuid, uuid),
  public.wl_group_admin(uuid, uuid, boolean),
  public.wl_group_show(uuid, uuid, boolean),
  public.wl_join_group(text),
  public.wl_send_feedback(text, text, text, text),
  public.wl_feedback_list(),
  public.wl_feedback_status(uuid, text, text),
  public.wl_save_profile(uuid, text, date, text, text, text[], text, text, numeric),
  public.wl_save_item(uuid, uuid, text, text, text, numeric, text, int, text[], text, text, uuid, boolean, uuid[], boolean, uuid[]),
  public.wl_idea_owned(uuid, text, boolean),
  public.wl_set_visible(uuid, boolean),
  public.wl_assign(uuid, uuid),
  public.wl_delete_item(uuid),
  public.wl_claim(uuid, boolean),
  public.wl_contribute(uuid, numeric),
  public.wl_set_purchased(uuid, boolean),
  public.wl_mark_given(uuid, date),
  public.wl_add_history(uuid, text, date, uuid, text, uuid[], uuid[]),
  public.wl_claim_with(uuid, uuid[]),
  public.wl_set_vis(uuid, text),
  public.wl_save_prefs(uuid, jsonb, text, text),
  public.wl_prefs_later(int),
  public.wl_set_givers(uuid, uuid[]),
  public.wl_save_series(uuid, uuid, text, text, text, numeric, text, int, boolean, int[], int[], text),
  public.wl_set_volume(uuid, int, text),
  public.wl_delete_series(uuid),
  public.wl_claim_volume(uuid, int, boolean),
  public.wl_volume_purchased(uuid, int, boolean),
  public.wl_volume_given(uuid, int, date),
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

-- Your family code: share it with family only. Replace change-me below with your own code
-- before the first run. Later runs keep the code you already have.
insert into public.wl_config (key, value) values ('family_code', to_jsonb('change-me'::text))
on conflict (key) do nothing;

-- The family becomes the first group (version 8): same code, everyone in it,
-- and everyone who has already signed in can manage it.
do $$
declare g uuid;
begin
  if not exists (select 1 from public.wl_groups) then
    insert into public.wl_groups (name, code, open)
    values ('Family', (select c.value #>> '{}' from public.wl_config c where c.key = 'family_code'), true)
    returning id into g;
    insert into public.wl_members (group_id, person_id, admin) select g, p.id, p.joined from public.wl_people p;
  end if;
end $$;
