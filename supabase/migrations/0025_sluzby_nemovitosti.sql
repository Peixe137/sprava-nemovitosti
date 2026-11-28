-- Služby a energie jednotky / nemovitosti (předpis SVJ, energie, internet…) – hlavní evidence.
-- Nájemní smlouva z nich přebírá zálohy a paušály; položka předpisu odkazuje na službu.

create table if not exists sluzba_nemovitosti (
  id uuid primary key default gen_random_uuid(),
  organizace_id uuid not null default aktualni_organizace() references organizace(id) on delete cascade,
  nemovitost_id uuid not null references nemovitost(id) on delete cascade,
  sluzba text not null check (sluzba ~ '^[a-z0-9_]{1,40}$'),
  upresneni text,
  dodavatel_id uuid references osoba(id) on delete set null,          -- komu platíme (SVJ, ČEZ…)
  naklad_mesicne numeric(12,2),                                        -- kolik platíme my (záloha dodavateli / předpis SVJ)
  zpusob text not null default 'zaloha' check (zpusob in ('zaloha','pausal','vlastnik','najemce_primo')),
  castka_najemce numeric(12,2),                                        -- výchozí částka pro nájemníka
  perioda text not null default 'mesicne' check (perioda in ('mesicne','ctvrtletne','pololetne','rocne')),
  meridlo_id uuid references meridlo(id) on delete set null,
  odberne_misto_id uuid references odberne_misto(id) on delete set null,
  klic text not null default 'spotreba' check (klic in ('spotreba','plocha','pevny','osoby')),
  platnost_od date,
  platnost_do date,
  poznamka text,
  vytvoreno timestamptz not null default now()
);
create index if not exists sluzba_nemovitosti_nem on sluzba_nemovitosti (nemovitost_id);
alter table sluzba_nemovitosti enable row level security;
create policy tym_cte on sluzba_nemovitosti for select using (moje_role(organizace_id) in ('majitel','spravce','ucetni','host','udrzbar'));
create policy tym_zakladat on sluzba_nemovitosti for insert with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_upravit on sluzba_nemovitosti for update using (moje_role(organizace_id) in ('majitel','spravce')) with check (moje_role(organizace_id) in ('majitel','spravce'));
create policy tym_mazat on sluzba_nemovitosti for delete using (moje_role(organizace_id) in ('majitel','spravce'));
grant select, insert, update, delete on sluzba_nemovitosti to authenticated;
create trigger zapsat_log after insert or update or delete on sluzba_nemovitosti for each row execute function zapsat_log();

alter table predpis_polozka add column if not exists sluzba_id uuid references sluzba_nemovitosti(id) on delete set null;

-- převod stávajících záloh a paušálů ze smluv na služby jednotek (částky a platby se nemění)
do $$
declare p record; v_id uuid; v_sluzba text; v_zpusob text;
begin
  for p in select pp.*, s.nemovitost_id from predpis_polozka pp join najemni_smlouva s on s.id = pp.smlouva_id
            where (pp.druh like 'zaloha\_%' or pp.druh like 'pausal\_%') and pp.sluzba_id is null and pp.platnost_do is null loop
    v_zpusob := case when p.druh like 'zaloha\_%' then 'zaloha' else 'pausal' end;
    v_sluzba := regexp_replace(p.druh, '^(zaloha|pausal)_', '');
    insert into sluzba_nemovitosti (organizace_id, nemovitost_id, sluzba, zpusob, castka_najemce, perioda, klic, poznamka,
                                    meridlo_id, odberne_misto_id)
    values (p.organizace_id, p.nemovitost_id, v_sluzba, v_zpusob, p.castka, p.perioda,
            case when v_zpusob = 'pausal' then 'pevny' else 'spotreba' end, p.popis,
            (select m.id from meridlo m where m.nemovitost_id = p.nemovitost_id and m.aktivni
               and m.druh = case v_sluzba when 'elektrina' then 'elektrina' when 'voda' then 'voda_studena' when 'tuv' then 'voda_tepla'
                                          when 'plyn' then 'plyn' when 'teplo' then 'teplo' end limit 1),
            (select o.id from odberne_misto o where o.nemovitost_id = p.nemovitost_id and o.komodita = v_sluzba and o.platnost_do is null limit 1))
    returning id into v_id;
    update predpis_polozka set sluzba_id = v_id where id = p.id;
  end loop;
end $$;
