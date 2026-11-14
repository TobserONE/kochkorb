-- Kochkorb – Schema "einkauf" im bestehenden Supabase-Projekt (Nihon-Pass)
--
-- Legt NUR neue Objekte im Schema "einkauf" an (plus einen eigenen Storage-
-- Bucket). Tabellen, Funktionen und Policies in "public" (Nihon-Pass) werden
-- nicht angefasst. Gefahrlos mehrfach ausführbar.
--
-- Sync-Muster (wie Nihon-Pass):
--   client_ts  vom Gerät gesetzt (ms) – entscheidet, wessen Fassung gewinnt
--   srv        nur vom Server gesetzt (ms) – Abhol-Zeiger "was fehlt mir noch"
--   deleted    Grabstein statt DELETE, damit Offline-Geräte Löschungen mitbekommen
-- Zeilen-IDs vergibt das Gerät (uuid), damit offline angelegt werden kann.

create schema if not exists einkauf;

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------------

create or replace function einkauf.now_ms()
returns bigint language sql volatile
as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- Stempelt srv/updated_at. Ältere Gerätefassungen (client_ts kleiner) gewinnen
-- nicht: die bestehende Zeile bleibt unverändert. Haushalt ist unveränderlich.
create or replace function einkauf.sync_stamp()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.client_ts < old.client_ts then
      return old;
    end if;
    new.household_id := old.household_id;
    new.created_at := old.created_at;
  end if;
  new.srv := einkauf.now_ms();
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Haushalt & Mitglieder
-- ---------------------------------------------------------------------------

create table if not exists einkauf.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 60),
  invite_code text not null unique
              default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_by  uuid not null references auth.users (id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists einkauf.members (
  household_id uuid not null references einkauf.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 40),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists members_user_idx on einkauf.members (user_id);

-- security definer, damit die Policies nicht rekursiv members abfragen
create or replace function einkauf.is_member(h uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from einkauf.members m
    where m.household_id = h and m.user_id = auth.uid()
  )
$$;

-- ---------------------------------------------------------------------------
-- Synchronisierte Haushaltsdaten
-- ---------------------------------------------------------------------------

create table if not exists einkauf.categories (
  id           uuid primary key,
  household_id uuid not null references einkauf.households (id) on delete cascade,
  name         text not null check (length(name) between 1 and 40),
  sort_order   int  not null default 0,
  client_ts    bigint  not null default 0,
  srv          bigint  not null default 0,
  deleted      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists categories_sync_idx on einkauf.categories (household_id, srv);

-- gelernte Zuordnung "name_key -> Kategorie". Geräte schreiben per Upsert auf
-- (household_id, name_key) ohne id – zwei Handys lernen dasselbe Wort konfliktfrei.
create table if not exists einkauf.category_memory (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references einkauf.households (id) on delete cascade,
  name_key     text not null,
  category_id  uuid not null references einkauf.categories (id) on delete cascade,
  client_ts    bigint  not null default 0,
  srv          bigint  not null default 0,
  deleted      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, name_key)
);
create index if not exists category_memory_sync_idx on einkauf.category_memory (household_id, srv);
create index if not exists category_memory_cat_idx on einkauf.category_memory (category_id);

create table if not exists einkauf.basics (
  id           uuid primary key,
  household_id uuid not null references einkauf.households (id) on delete cascade,
  name         text not null check (length(name) between 1 and 60),
  synonyms     text[] not null default '{}',
  client_ts    bigint  not null default 0,
  srv          bigint  not null default 0,
  deleted      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists basics_sync_idx on einkauf.basics (household_id, srv);

-- Eigene Rezepte UND favorisierte Spoonacular-Rezepte (als deutsche Kopie,
-- damit sie offline lesbar sind). Nicht favorisierte API-Rezepte liegen nur
-- im globalen recipe_cache.
create table if not exists einkauf.recipes (
  id            uuid primary key,
  household_id  uuid not null references einkauf.households (id) on delete cascade,
  source        text not null default 'eigen' check (source in ('eigen', 'spoonacular')),
  external_id   text,
  title         text not null check (length(title) between 1 and 200),
  image_path    text,            -- Storage-Pfad bei eigenen Fotos
  image_url     text,            -- externe Bild-URL (Spoonacular)
  servings      int  not null default 4 check (servings between 1 and 100),
  ready_minutes int  check (ready_minutes is null or ready_minutes between 0 and 10000),
  ingredients   jsonb not null default '[]',  -- [{amount, unit, name, note}]
  steps         jsonb not null default '[]',  -- ["Schritt 1", ...]
  source_url    text,
  attribution   text,
  favorite      boolean not null default false,
  created_by    uuid references auth.users (id) on delete set null,
  client_ts     bigint  not null default 0,
  srv           bigint  not null default 0,
  deleted       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint external_needs_id check (source = 'eigen' or external_id is not null)
);
create index if not exists recipes_sync_idx on einkauf.recipes (household_id, srv);
create unique index if not exists recipes_external_uq
  on einkauf.recipes (household_id, external_id) where source = 'spoonacular';

-- Ein Listeneintrag = ein "Teil". Gleiche offene name_key werden in der
-- Anzeige zusammengeführt (keine Schreib-Races beim Zusammenführen).
create table if not exists einkauf.list_entries (
  id           uuid primary key,
  household_id uuid not null references einkauf.households (id) on delete cascade,
  name         text not null check (length(name) between 1 and 120),
  name_key     text not null,
  amount       numeric check (amount is null or amount > 0),
  unit         text,
  category_id  uuid references einkauf.categories (id) on delete set null,
  recipe_id    uuid,            -- kein FK: API-Rezepte stehen evtl. nicht in recipes
  recipe_title text,
  basic_id     uuid references einkauf.basics (id) on delete set null,
  checked_at   timestamptz,
  checked_by   uuid references auth.users (id) on delete set null,
  created_by   uuid references auth.users (id) on delete set null,
  client_ts    bigint  not null default 0,
  srv          bigint  not null default 0,
  deleted      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists list_entries_sync_idx on einkauf.list_entries (household_id, srv);
create index if not exists list_entries_open_idx
  on einkauf.list_entries (household_id, name_key) where not deleted and checked_at is null;
create index if not exists list_entries_cat_idx on einkauf.list_entries (category_id);
create index if not exists list_entries_basic_idx on einkauf.list_entries (basic_id);

-- Trigger auf alle Sync-Tabellen
do $$
declare t text;
begin
  foreach t in array array['categories','category_memory','basics','recipes','list_entries'] loop
    execute format('drop trigger if exists %I_stamp on einkauf.%I', t, t);
    execute format(
      'create trigger %I_stamp before insert or update on einkauf.%I
         for each row execute function einkauf.sync_stamp()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Nur für Edge Functions (service_role): Cache & Kontingent
-- ---------------------------------------------------------------------------

create table if not exists einkauf.recipe_cache (
  external_id text primary key,
  data_de     jsonb not null,      -- übersetztes Rezept
  fetched_at  timestamptz not null default now()
);

create table if not exists einkauf.translations (
  hash       text primary key,     -- sha256 des englischen Texts
  text_de    text not null,
  created_at timestamptz not null default now()
);

create table if not exists einkauf.api_usage (
  day     date primary key default (now() at time zone 'utc')::date,
  points  numeric not null default 0,
  deepl_chars int not null default 0
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table einkauf.households      enable row level security;
alter table einkauf.members         enable row level security;
alter table einkauf.categories      enable row level security;
alter table einkauf.category_memory enable row level security;
alter table einkauf.basics          enable row level security;
alter table einkauf.recipes         enable row level security;
alter table einkauf.list_entries    enable row level security;
alter table einkauf.recipe_cache    enable row level security;  -- keine Policy: nur service_role
alter table einkauf.translations    enable row level security;  -- keine Policy: nur service_role
alter table einkauf.api_usage       enable row level security;  -- keine Policy: nur service_role

drop policy if exists "Mitglieder lesen" on einkauf.households;
create policy "Mitglieder lesen" on einkauf.households
  for select to authenticated using (einkauf.is_member(id));
drop policy if exists "Mitglieder benennen um" on einkauf.households;
create policy "Mitglieder benennen um" on einkauf.households
  for update to authenticated using (einkauf.is_member(id)) with check (einkauf.is_member(id));

drop policy if exists "Mitglieder sehen Mitglieder" on einkauf.members;
create policy "Mitglieder sehen Mitglieder" on einkauf.members
  for select to authenticated using (einkauf.is_member(household_id));
drop policy if exists "Eigenen Namen ändern" on einkauf.members;
create policy "Eigenen Namen ändern" on einkauf.members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Haushalt verlassen" on einkauf.members;
create policy "Haushalt verlassen" on einkauf.members
  for delete to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['categories','category_memory','basics','recipes','list_entries'] loop
    execute format('drop policy if exists "Haushalt" on einkauf.%I', t);
    execute format(
      'create policy "Haushalt" on einkauf.%I for all to authenticated
         using (einkauf.is_member(household_id))
         with check (einkauf.is_member(household_id))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Startdaten & RPCs
-- ---------------------------------------------------------------------------

create or replace function einkauf.seed_household(h uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare
  cats text[] := array['Obst & Gemüse','Brot & Backwaren','Kühlregal','Fleisch & Fisch',
    'Tiefkühl','Nudeln, Reis & Konserven','Backen & Gewürze','Süßes & Snacks',
    'Getränke','Drogerie & Haushalt','Sonstiges'];
  i int;
begin
  for i in 1 .. array_length(cats, 1) loop
    insert into einkauf.categories (id, household_id, name, sort_order, client_ts)
    values (gen_random_uuid(), h, cats[i], i * 10, einkauf.now_ms());
  end loop;

  insert into einkauf.basics (id, household_id, name, synonyms, client_ts)
  select gen_random_uuid(), h, b.name, b.syn, einkauf.now_ms()
  from (values
    ('Salz',          array['Meersalz','Jodsalz','Speisesalz','Salz und Pfeffer']),
    ('Pfeffer',       array['schwarzer Pfeffer','Pfeffer aus der Mühle','Salz und Pfeffer']),
    ('Zucker',        array['weißer Zucker','Kristallzucker']),
    ('Öl',            array['Olivenöl','Sonnenblumenöl','Rapsöl','Pflanzenöl','Speiseöl']),
    ('Essig',         array['Weißweinessig','Balsamico','Apfelessig']),
    ('Mehl',          array['Weizenmehl','Mehl Type 405']),
    ('Brühe',         array['Gemüsebrühe','Hühnerbrühe','Rinderbrühe','Brühwürfel']),
    ('Paprikapulver', array['Paprika edelsüß','Paprika rosenscharf','geräuchertes Paprikapulver']),
    ('Currypulver',   array['Curry']),
    ('Oregano',       array['getrockneter Oregano']),
    ('Zimt',          array['gemahlener Zimt']),
    ('Muskatnuss',    array['Muskat']),
    ('Chiliflocken',  array['Chili','Chilipulver','Cayennepfeffer']),
    ('Senf',          array['mittelscharfer Senf','Dijon-Senf']),
    ('Sojasauce',     array['Sojasoße']),
    ('Honig',         array[]::text[]),
    ('Tomatenmark',   array[]::text[]),
    ('Backpulver',    array[]::text[]),
    ('Speisestärke',  array['Maisstärke','Stärke']),
    ('Vanillezucker', array['Vanillinzucker'])
  ) as b(name, syn);
end;
$$;

create or replace function einkauf.create_household(p_name text, p_display_name text)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  insert into einkauf.households (name, created_by)
  values (p_name, auth.uid()) returning id into h;
  insert into einkauf.members (household_id, user_id, display_name)
  values (h, auth.uid(), p_display_name);
  perform einkauf.seed_household(h);
  return h;
end;
$$;

create or replace function einkauf.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  select id into h from einkauf.households where invite_code = upper(trim(p_code));
  if h is null then raise exception 'Einladungscode ungültig'; end if;
  insert into einkauf.members (household_id, user_id, display_name)
  values (h, auth.uid(), p_display_name)
  on conflict (household_id, user_id) do nothing;
  return h;
end;
$$;

create or replace function einkauf.new_invite_code(p_household uuid)
returns text language plpgsql security definer
set search_path = ''
as $$
declare c text;
begin
  if not einkauf.is_member(p_household) then raise exception 'kein Mitglied'; end if;
  update einkauf.households
     set invite_code = upper(substr(md5(gen_random_uuid()::text), 1, 8)), updated_at = now()
   where id = p_household returning invite_code into c;
  return c;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rechte (eigenes Schema braucht explizite Grants) & Realtime
-- ---------------------------------------------------------------------------

grant usage on schema einkauf to authenticated, service_role;
revoke all on all tables in schema einkauf from anon;
grant select, insert, update, delete on all tables in schema einkauf to authenticated;
revoke all on einkauf.recipe_cache, einkauf.translations, einkauf.api_usage from authenticated;
grant all on all tables in schema einkauf to service_role;
revoke execute on all functions in schema einkauf from public, anon;
grant execute on function einkauf.create_household(text, text),
                          einkauf.join_household(text, text),
                          einkauf.new_invite_code(uuid),
                          einkauf.is_member(uuid),
                          einkauf.now_ms() to authenticated;  -- now_ms: im Sync-Trigger aufgerufen
revoke execute on function einkauf.seed_household(uuid) from authenticated;

do $$
declare t text;
begin
  foreach t in array array['households','members','categories','category_memory','basics','recipes','list_entries'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'einkauf' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table einkauf.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Storage: Fotos eigener Rezepte unter <household_id>/<recipe_id>.jpg
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('einkauf-bilder', 'einkauf-bilder', false, 2097152, array['image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists "einkauf-bilder Haushalt lesen" on storage.objects;
create policy "einkauf-bilder Haushalt lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'einkauf-bilder'
         and einkauf.is_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "einkauf-bilder Haushalt schreiben" on storage.objects;
create policy "einkauf-bilder Haushalt schreiben" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'einkauf-bilder'
              and einkauf.is_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "einkauf-bilder Haushalt ändern" on storage.objects;
create policy "einkauf-bilder Haushalt ändern" on storage.objects
  for update to authenticated
  using (bucket_id = 'einkauf-bilder'
         and einkauf.is_member(((storage.foldername(name))[1])::uuid));

drop policy if exists "einkauf-bilder Haushalt löschen" on storage.objects;
create policy "einkauf-bilder Haushalt löschen" on storage.objects
  for delete to authenticated
  using (bucket_id = 'einkauf-bilder'
         and einkauf.is_member(((storage.foldername(name))[1])::uuid));
