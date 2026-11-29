-- Číslo účtu u kontaktů a vlastníků; výnosnost počítá nájem i paušály (zálohy na služby ne).
alter table osoba add column if not exists cislo_uctu text;
alter table vlastnik add column if not exists cislo_uctu text;

create or replace view v_vynosnost with (security_invoker = true) as
with roky as (
  select distinct extract(year from d)::int as rok, nemovitost_id from (
    select p.obdobi as d, s.nemovitost_id from pohledavka p join najemni_smlouva s on s.id = p.smlouva_id where p.obdobi is not null
    union all select datum, nemovitost_id from naklad
    union all select datum, nemovitost_id from prijem_ostatni
    union all select odjezd, nemovitost_id from rezervace where stav <> 'zrusena'
  ) x
),
predepsano as (
  select s.nemovitost_id, extract(year from p.obdobi)::int rok,
         sum(pp.castka) filter (where pp.druh not like 'zaloha\_%') as najem_predepsany
  from pohledavka p
  join najemni_smlouva s on s.id = p.smlouva_id
  join pohledavka_polozka pp on pp.pohledavka_id = p.id
  where p.druh = 'mesicni'
  group by 1,2
),
vybrano as (
  select s.nemovitost_id, extract(year from p.obdobi)::int rok,
         round(sum(pp.castka * case when p.castka = 0 then 0 else p.uhrazeno / p.castka end)
           filter (where pp.druh not like 'zaloha\_%'), 2) as najem_vybrany
  from pohledavka p
  join najemni_smlouva s on s.id = p.smlouva_id
  join pohledavka_polozka pp on pp.pohledavka_id = p.id
  where p.druh = 'mesicni'
  group by 1,2
),
nakl as (
  select nemovitost_id, extract(year from datum)::int rok,
         sum(castka_celkem) filter (where kategorie not in ('technicke_zhodnoceni','porizeni') and sluzba_vyuctovani is null) as provozni_naklady,
         sum(castka_celkem) filter (where kategorie = 'technicke_zhodnoceni') as investice
  from naklad group by 1,2
),
ost as (
  select nemovitost_id, rok, sum(c) as ostatni_prijmy from (
    select nemovitost_id, extract(year from datum)::int rok, castka c from prijem_ostatni
    -- krátkodobé pronájmy: čistá výplata bez poplatku z pobytu (ten se odvádí obci)
    union all select nemovitost_id, extract(year from odjezd)::int, coalesce(vyplata,0) - coalesce(poplatek_z_pobytu,0)
      from rezervace where stav <> 'zrusena'
  ) x group by 1,2
)
select n.organizace_id, n.id as nemovitost_id, n.nazev, n.typ_kod, r.rok,
       coalesce(pr.najem_predepsany,0) as najem_predepsany,
       coalesce(vy.najem_vybrany,0)    as najem_vybrany,
       coalesce(pr.najem_predepsany,0) - coalesce(vy.najem_vybrany,0) as ztrata_neplaceni,
       coalesce(o.ostatni_prijmy,0)    as ostatni_prijmy,
       coalesce(k.provozni_naklady,0)  as provozni_naklady,
       coalesce(k.investice,0)         as investice,
       coalesce(vy.najem_vybrany,0) + coalesce(o.ostatni_prijmy,0) - coalesce(k.provozni_naklady,0) as cisty_provozni_vynos,
       round(100 * (coalesce(vy.najem_vybrany,0) + coalesce(o.ostatni_prijmy,0) - coalesce(k.provozni_naklady,0))
             / nullif(n.porizovaci_cena + coalesce(n.vedlejsi_naklady_porizeni,0), 0), 2) as vynos_z_porizeni_pct,
       round(100 * (coalesce(vy.najem_vybrany,0) + coalesce(o.ostatni_prijmy,0) - coalesce(k.provozni_naklady,0))
             / nullif(n.trzni_hodnota, 0), 2) as vynos_z_trzni_hodnoty_pct
from roky r
join nemovitost n on n.id = r.nemovitost_id
left join predepsano pr on pr.nemovitost_id = n.id and pr.rok = r.rok
left join vybrano vy    on vy.nemovitost_id = n.id and vy.rok = r.rok
left join nakl k        on k.nemovitost_id = n.id and k.rok = r.rok
left join ost o         on o.nemovitost_id = n.id and o.rok = r.rok;
