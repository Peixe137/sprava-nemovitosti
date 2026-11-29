-- Formulář pro nové nájemníky (veřejný odkaz s tokenem) + loga vlastníků + datum narození.

alter table osoba add column if not exists datum_narozeni date;
alter table vlastnik add column if not exists logo_cesta text;
alter table vlastnik add column if not exists logo_vychozi boolean not null default false;

-- veřejný bucket na loga (zobrazují se i nepřihlášenému nájemníkovi ve formuláři)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('loga', 'loga', true, 2097152, array['image/png','image/jpeg','image/svg+xml','image/webp'])
on conflict (id) do update set public = true;
drop policy if exists "loga nahrava" on storage.objects;
drop policy if exists "loga upravuje" on storage.objects;
drop policy if exists "loga maze" on storage.objects;
create policy "loga nahrava" on storage.objects for insert to authenticated
  with check (bucket_id = 'loga' and moje_role(((storage.foldername(name))[1])::uuid) in ('majitel','spravce'));
create policy "loga upravuje" on storage.objects for update to authenticated
  using (bucket_id = 'loga' and moje_role(((storage.foldername(name))[1])::uuid) in ('majitel','spravce'));
create policy "loga maze" on storage.objects for delete to authenticated
  using (bucket_id = 'loga' and moje_role(((storage.foldername(name))[1])::uuid) in ('majitel','spravce'));

create table if not exists formular_najemnika (
  id uuid primary key default gen_random_uuid(),
  organizace_id uuid not null default aktualni_organizace() references organizace(id) on delete cascade,
  token text not null unique default translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_'),
  nemovitost_id uuid references nemovitost(id) on delete set null,
  poznamka text,
  platny_do date not null default (current_date + 14),
  stav text not null default 'cekame' check (stav in ('cekame','vyplneno','zpracovano','zruseno')),
  data jsonb,
  vyplneno timestamptz,
  osoba_id uuid references osoba(id) on delete set null,
  vytvoril uuid default auth.uid(),
  vytvoreno timestamptz not null default now()
);
alter table formular_najemnika enable row level security;
create policy tym_cte on formular_najemnika for select using (moje_role(organizace_id) in ('majitel','spravce','ucetni'));
create policy tym_zakladat on formular_najemnika for insert with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_upravit on formular_najemnika for update using (moje_role(organizace_id) in ('majitel','spravce')) with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_mazat on formular_najemnika for delete using (moje_role(organizace_id) in ('majitel','spravce'));
grant select, insert, update, delete on formular_najemnika to authenticated;
create trigger zapsat_log after insert or update or delete on formular_najemnika for each row execute function zapsat_log();

-- Veřejné čtení formuláře podle tokenu: jen to, co nájemník potřebuje vidět.
create or replace function formular_nacist(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f formular_najemnika%rowtype; n nemovitost%rowtype; v_logo text; v_vlastnik text;
begin
  select * into f from formular_najemnika where token = p_token;
  if not found then return jsonb_build_object('stav', 'neexistuje'); end if;
  if f.stav = 'zruseno' then return jsonb_build_object('stav', 'zruseno'); end if;
  if f.stav <> 'cekame' then return jsonb_build_object('stav', 'vyplneno'); end if;
  if f.platny_do < current_date then return jsonb_build_object('stav', 'vyprsel'); end if;
  select * into n from nemovitost where id = f.nemovitost_id;
  -- logo: vlastník nemovitosti (u jednotky budovy), jinak výchozí logo organizace
  select v.logo_cesta, v.nazev into v_logo, v_vlastnik from vlastnictvi x join vlastnik v on v.id = x.vlastnik_id
   where x.nemovitost_id in (n.id, n.nadrazena_id) and x.platnost_do is null and v.logo_cesta is not null limit 1;
  if v_logo is null then
    select logo_cesta into v_logo from vlastnik where organizace_id = f.organizace_id and logo_vychozi and logo_cesta is not null limit 1;
  end if;
  return jsonb_build_object('stav', 'cekame', 'nemovitost', n.nazev,
    'adresa', nullif(concat_ws(', ', nullif(concat_ws(' ', n.ulice, n.cislo_popisne), ''), n.obec), ''),
    'logo', v_logo, 'platny_do', f.platny_do);
end $$;

-- Veřejné odeslání: uloží data, jen jednou a jen do platnosti; správci založí úkol.
create or replace function formular_odeslat(p_token text, p_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare f formular_najemnika%rowtype; v_jmeno text;
begin
  select * into f from formular_najemnika where token = p_token for update;
  if not found or f.stav <> 'cekame' or f.platny_do < current_date then return 'neplatny'; end if;
  if length(p_data::text) > 20000 then return 'prilis_dlouhe'; end if;
  update formular_najemnika set data = p_data, stav = 'vyplneno', vyplneno = now() where id = f.id;
  v_jmeno := coalesce(nullif(p_data->>'nazev_firmy', ''), nullif(concat_ws(' ', p_data->>'jmeno', p_data->>'prijmeni'), ''), 'nájemník');
  insert into termin (organizace_id, druh, nazev, datum, opakovani, upozornit_dni, nemovitost_id, priorita, popis)
  values (f.organizace_id, 'ukol', 'Nájemník vyplnil údaje: ' || v_jmeno, current_date, 'zadne', 30, f.nemovitost_id, 'dulezite',
          'Zkontrolovat v Nájemníci → Formuláře pro nájemníky a založit nájemníka a smlouvu.');
  return 'ok';
end $$;
grant execute on function formular_nacist(text) to anon, authenticated;
grant execute on function formular_odeslat(text, jsonb) to anon, authenticated;
