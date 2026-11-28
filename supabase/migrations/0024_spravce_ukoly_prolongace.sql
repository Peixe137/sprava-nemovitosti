-- Správce nemovitosti (uživatel aplikace), zodpovědný u úkolů, úkol k automatické prolongaci smlouvy.

alter table nemovitost add column if not exists spravce_id uuid references auth.users(id) on delete set null;
alter table termin add column if not exists zodpovedny_id uuid references auth.users(id) on delete set null;

-- administrátor (majitel) organizace
create or replace function administrator_organizace(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from clenstvi where organizace_id = p_org and role = 'majitel' order by user_id limit 1
$$;
grant execute on function administrator_organizace(uuid) to authenticated;

-- zatím všude administrátor
update nemovitost set spravce_id = administrator_organizace(organizace_id) where spravce_id is null;
update termin t set zodpovedny_id = coalesce((select n.spravce_id from nemovitost n where n.id = t.nemovitost_id), administrator_organizace(t.organizace_id))
 where zodpovedny_id is null;

create or replace function vychozi_spravce() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.spravce_id is null then
    new.spravce_id := coalesce((select spravce_id from nemovitost where id = new.nadrazena_id), administrator_organizace(new.organizace_id));
  end if;
  return new;
end $$;
drop trigger if exists vychozi_spravce on nemovitost;
create trigger vychozi_spravce before insert on nemovitost for each row execute function vychozi_spravce();

create or replace function vychozi_zodpovedny() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.zodpovedny_id is null then
    new.zodpovedny_id := coalesce((select spravce_id from nemovitost where id = new.nemovitost_id), administrator_organizace(new.organizace_id));
  end if;
  return new;
end $$;
drop trigger if exists vychozi_zodpovedny on termin;
create trigger vychozi_zodpovedny before insert or update on termin for each row execute function vychozi_zodpovedny();

-- Smlouva s automatickou prolongací → úkol 2 měsíce před koncem nájmu (správci nemovitosti, jinak administrátorovi)
create or replace function ukol_prolongace() returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from termin where smlouva_id = new.id and druh = 'konec_smlouvy' and not splneno limit 1;
  if new.auto_prolongace and new.datum_do is not null and new.stav = 'aktivni' then
    if v_id is null then
      insert into termin (organizace_id, druh, nazev, datum, opakovani, upozornit_dni, nemovitost_id, smlouva_id, priorita, popis)
      values (new.organizace_id, 'konec_smlouvy', 'Prolongace nájmu VS ' || new.variabilni_symbol,
              (new.datum_do - interval '2 months')::date, 'zadne', 14, new.nemovitost_id, new.id, 'dulezite',
              'Smlouva má automatickou prolongaci, nájem končí ' || to_char(new.datum_do, 'DD.MM.YYYY') ||
              '. Zkontrolovat, zda nájemník pokračuje, případně upravit konec nájmu ve smlouvě.');
    else
      update termin set datum = (new.datum_do - interval '2 months')::date, nemovitost_id = new.nemovitost_id,
             nazev = 'Prolongace nájmu VS ' || new.variabilni_symbol,
             popis = 'Smlouva má automatickou prolongaci, nájem končí ' || to_char(new.datum_do, 'DD.MM.YYYY') ||
                     '. Zkontrolovat, zda nájemník pokračuje, případně upravit konec nájmu ve smlouvě.'
       where id = v_id;
    end if;
  elsif v_id is not null then
    delete from termin where id = v_id;
  end if;
  return new;
end $$;
drop trigger if exists ukol_prolongace on najemni_smlouva;
create trigger ukol_prolongace after insert or update of auto_prolongace, datum_do, stav, variabilni_symbol, nemovitost_id on najemni_smlouva
  for each row execute function ukol_prolongace();

-- úkol nahrazuje automatický řádek ze smlouvy (ať se konec nájmu neukazuje dvakrát)
create or replace view v_terminy with (security_invoker = true) as
 select t.organizace_id, 'termin'::text as zdroj, t.id, t.druh, t.nazev, t.datum, t.nemovitost_id
   from termin t
  where not t.splneno and t.datum <= current_date + t.upozornit_dni
union all
 select d.organizace_id, 'dokument'::text, d.id, d.typ_kod, d.nazev, d.platnost_do, d.nemovitost_id
   from dokument d
  where d.platnost_do is not null and d.platnost_do <= current_date + 30
union all
 select s.organizace_id, 'smlouva'::text, s.id, 'konec_smlouvy'::text, 'Konec nájmu VS ' || s.variabilni_symbol, s.datum_do, s.nemovitost_id
   from najemni_smlouva s
  where s.stav = 'aktivni' and not s.auto_prolongace and s.datum_do <= current_date + 90
union all
 select m.organizace_id, 'meridlo'::text, m.id, 'cejch_meridla'::text,
        'Cejch: ' || case m.druh when 'voda_studena' then 'vodoměr SV' when 'voda_tepla' then 'vodoměr TV' when 'elektrina' then 'elektroměr'
                                  when 'plyn' then 'plynoměr' when 'teplo' then 'měřič tepla' else 'rozúčtovač' end
          || coalesce(' ' || m.vyrobni_cislo, '') || ' – ' || n.nazev,
        m.cejch_do, m.nemovitost_id
   from meridlo m join nemovitost n on n.id = m.nemovitost_id
  where m.aktivni and m.cejch_do is not null and m.cejch_do <= current_date + 60;

-- existující smlouvy s prolongací
update najemni_smlouva set auto_prolongace = auto_prolongace where auto_prolongace;
