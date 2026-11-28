-- Vlastní položky číselníků (komodity/služby energií, druhy plateb), automatická prolongace smluv, paušály.

create table if not exists ciselnik (
  id uuid primary key default gen_random_uuid(),
  organizace_id uuid not null default aktualni_organizace() references organizace(id) on delete cascade,
  skupina text not null check (skupina in ('komodita','sluzba','predpis')),
  kod text not null check (kod ~ '^[a-z0-9_]{1,40}$'),
  nazev text not null,
  vytvoreno timestamptz not null default now(),
  unique (organizace_id, skupina, kod)
);
alter table ciselnik enable row level security;
create policy tym_cte on ciselnik for select using (moje_role(organizace_id) in ('majitel','spravce','ucetni','host','udrzbar'));
create policy tym_zakladat on ciselnik for insert with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_upravit on ciselnik for update using (moje_role(organizace_id) in ('majitel','spravce')) with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_mazat on ciselnik for delete using (moje_role(organizace_id) in ('majitel','spravce'));
grant select, insert, update, delete on ciselnik to authenticated;

-- Pevné seznamy → libovolný kód (výchozí položky jsou v aplikaci, vlastní v tabulce ciselnik)
alter table predpis_polozka drop constraint if exists predpis_polozka_druh_check;
alter table predpis_polozka add constraint predpis_polozka_druh_check check (druh ~ '^[a-z0-9_]{1,40}$');
alter table odberne_misto drop constraint if exists odberne_misto_komodita_check;
alter table odberne_misto add constraint odberne_misto_komodita_check check (komodita ~ '^[a-z0-9_]{1,40}$');
alter table naklad drop constraint if exists naklad_sluzba_vyuctovani_check;
alter table naklad add constraint naklad_sluzba_vyuctovani_check check (sluzba_vyuctovani ~ '^[a-z0-9_]{1,40}$');

-- Automatická prolongace
alter table najemni_smlouva add column if not exists auto_prolongace boolean not null default false;

create or replace view v_terminy with (security_invoker = true) as
 select t.organizace_id, 'termin'::text as zdroj, t.id, t.druh, t.nazev, t.datum, t.nemovitost_id
   from termin t
  where not t.splneno and t.datum <= current_date + t.upozornit_dni
union all
 select d.organizace_id, 'dokument'::text, d.id, d.typ_kod, d.nazev, d.platnost_do, d.nemovitost_id
   from dokument d
  where d.platnost_do is not null and d.platnost_do <= current_date + 30
union all
 select s.organizace_id, 'smlouva'::text, s.id, 'konec_smlouvy'::text,
        'Konec nájmu VS ' || s.variabilni_symbol || case when s.auto_prolongace then ' – automatická prolongace' else '' end,
        s.datum_do, s.nemovitost_id
   from najemni_smlouva s
  where s.stav = 'aktivni' and s.datum_do <= case when s.auto_prolongace then (current_date + interval '2 months')::date else current_date + 90 end
union all
 select m.organizace_id, 'meridlo'::text, m.id, 'cejch_meridla'::text,
        'Cejch: ' || case m.druh when 'voda_studena' then 'vodoměr SV' when 'voda_tepla' then 'vodoměr TV' when 'elektrina' then 'elektroměr'
                                  when 'plyn' then 'plynoměr' when 'teplo' then 'měřič tepla' else 'rozúčtovač' end
          || coalesce(' ' || m.vyrobni_cislo, '') || ' – ' || n.nazev,
        m.cejch_do, m.nemovitost_id
   from meridlo m join nemovitost n on n.id = m.nemovitost_id
  where m.aktivni and m.cejch_do is not null and m.cejch_do <= current_date + 60;

-- Paušál za elektřinu (garáž/sklad Bechyně) není záloha k vyúčtování
update predpis_polozka set druh = 'pausal_elektrina'
 where druh = 'zaloha_elektrina' and popis ilike 'paušál%';
update pohledavka_polozka pp set druh = 'pausal_elektrina'
  from pohledavka h where h.id = pp.pohledavka_id and pp.druh = 'zaloha_elektrina'
   and h.smlouva_id in (select smlouva_id from predpis_polozka where druh = 'pausal_elektrina');
create trigger zapsat_log after insert or update or delete on ciselnik for each row execute function zapsat_log();
