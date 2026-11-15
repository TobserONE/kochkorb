-- Kochkorb: Registrierung nur mit Einladung.
--
-- Ein Login (auth.users) kann im gemeinsamen Supabase-Projekt weiter jeder anlegen – die Registrierung
-- global zu sperren würde auch die Nihon-App treffen. Ohne Haushalt kann man in Kochkorb aber nichts
-- tun (alle Tabellen hängen per RLS an der Mitgliedschaft, die Rezeptsuche prüft sie auch). Darum:
--   • Haushalt beitreten: nur mit Einladungscode des Haushalts (wie bisher).
--   • Neuen Haushalt gründen: nur wer schon Mitglied ist, oder mit einer Gründungs-Einladung,
--     die ein Mitglied erzeugt hat (einmal gültig, 14 Tage).

create table if not exists einkauf.signup_invites (
  code        text primary key,
  created_by  uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  used_by     uuid references auth.users (id) on delete set null,
  used_at     timestamptz
);
alter table einkauf.signup_invites enable row level security;
-- Keine Policies: Zugriff nur über die Funktionen unten.
revoke all on einkauf.signup_invites from authenticated, anon;
grant all on einkauf.signup_invites to service_role;

/** Gründungs-Einladung erzeugen (nur für Mitglieder eines Haushalts). */
create or replace function einkauf.new_signup_invite()
returns text language plpgsql security definer
set search_path = ''
as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  if not exists (select 1 from einkauf.members where user_id = auth.uid()) then
    raise exception 'Nur Mitglieder eines Haushalts können einladen';
  end if;
  c := upper(substr(md5(gen_random_uuid()::text), 1, 10));
  insert into einkauf.signup_invites (code, created_by) values (c, auth.uid());
  return c;
end;
$$;

/** Prüft eine Gründungs-Einladung, ohne sie zu verbrauchen (für die Anzeige vor der Registrierung). */
create or replace function einkauf.check_invite(p_code text)
returns text language sql security definer stable
set search_path = ''
as $$
  select case
    when exists (select 1 from einkauf.households where invite_code = upper(trim(p_code))) then 'haushalt'
    when exists (select 1 from einkauf.signup_invites
                  where code = upper(trim(p_code)) and used_by is null and expires_at > now()) then 'gruendung'
    else 'ungueltig'
  end;
$$;

drop function if exists einkauf.create_household(text, text);
create or replace function einkauf.create_household(p_name text, p_display_name text, p_code text default null)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  if not exists (select 1 from einkauf.members where user_id = auth.uid()) then
    update einkauf.signup_invites
       set used_by = auth.uid(), used_at = now()
     where code = upper(trim(coalesce(p_code, ''))) and used_by is null and expires_at > now();
    if not found then raise exception 'Für einen neuen Haushalt brauchst du eine gültige Einladung'; end if;
  end if;
  insert into einkauf.households (name, created_by)
  values (p_name, auth.uid()) returning id into h;
  insert into einkauf.members (household_id, user_id, display_name)
  values (h, auth.uid(), p_display_name);
  perform einkauf.seed_household(h);
  return h;
end;
$$;

-- Mitglieder dürfen nur ihren Anzeigenamen ändern – nicht die Haushalts-ID ihrer Mitgliedschaft.
revoke update on einkauf.members from authenticated;
grant update (display_name) on einkauf.members to authenticated;

revoke execute on function einkauf.new_signup_invite(), einkauf.check_invite(text),
  einkauf.create_household(text, text, text) from public, anon;
grant execute on function einkauf.new_signup_invite(), einkauf.check_invite(text),
  einkauf.create_household(text, text, text) to authenticated;
-- Prüfen geht auch vor dem Login (Einladungslink öffnen → „Konto erstellen“ anzeigen)
grant execute on function einkauf.check_invite(text) to anon;
grant usage on schema einkauf to anon;
