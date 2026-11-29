import Link from "next/link";
import { FormularBezZtraty } from "@/components/FormularBezZtraty";
import { KontrolaObdobi } from "@/components/KontrolaObdobi";
import { supabaseServer } from "@/lib/supabase/server";
import { Odeslat } from "@/components/Odeslat";
import { Chyba, Nadpis } from "@/components/Chyba";
import { pridatSmlouvu } from "../actions";
import { AresTlacitko } from "@/components/AresTlacitko";
import { HledatNemovitost } from "@/components/HledatNemovitost";
import { moznostiNemovitosti } from "@/lib/vyberNemovitosti";
import { PolozkyPredpisu, type Polozka } from "@/components/PolozkyPredpisu";
import { lvAJednotka, cisloSmlouvy } from "@/lib/jednotka";
import { dnesIso, datum, nazevPolozky } from "@/lib/format";
import { nactiCiselnik } from "@/lib/ciselnik";
import { AdresaPole } from "@/components/AdresaPole";

export default async function NovaSmlouva({ searchParams }: PageProps<"/smlouvy/nova">) {
  const { chyba, nemovitost, osoba, spolu } = await searchParams;
  const nemId = String(nemovitost ?? "");
  const osobaId = typeof osoba === "string" ? osoba : "";
  const spoluIds = typeof spolu === "string" ? spolu.split(",").filter(Boolean) : [];
  const supabase = await supabaseServer();
  const [nem, vl, osoby, druhy, obsazeno] = await Promise.all([
    moznostiNemovitosti(supabase),
    supabase.from("vlastnik").select("id, nazev, zkratka").order("nazev"),
    supabase.from("osoba").select("id, jmeno, prijmeni, nazev_firmy, ico, telefon, email").is("firma_id", null).order("prijmeni"),
    nactiCiselnik(supabase, "predpis"),
    nemId ? supabase.from("najemni_smlouva").select("variabilni_symbol, datum_od, datum_do, najemni_smlouva_osoba(role, osoba(jmeno, prijmeni, nazev_firmy))")
      .eq("nemovitost_id", nemId).eq("stav", "aktivni").or(`datum_do.is.null,datum_do.gte.${dnesIso()}`) : Promise.resolve({ data: [] }),
  ]);
  const adresar = (osoby.data ?? []).map((o) => ({
    id: o.id, nazev: o.nazev_firmy ?? [o.prijmeni, o.jmeno].filter(Boolean).join(" "),
    popis: [o.nazev_firmy && [o.jmeno, o.prijmeni].filter(Boolean).join(" "), o.ico && `IČO ${o.ico}`, o.telefon, o.email].filter(Boolean).join(" · "),
  }));
  type Obsazeno = { variabilni_symbol: string; datum_od: string; datum_do: string | null; najemni_smlouva_osoba: { role: string; osoba: { jmeno: string | null; prijmeni: string | null; nazev_firmy: string | null } | null }[] };
  const pronajato = (obsazeno.data ?? []) as unknown as Obsazeno[];

  // předvyplnění z nemovitosti a z poslední smlouvy na ní
  let vs: string | null = null, jednotka: Awaited<ReturnType<typeof lvAJednotka>> = null;
  let posledni: { den_splatnosti: number; kauce_castka: number | null; predpis_polozka: Polozka[] } | null = null;
  if (nemId) {
    const [n, v, p] = await Promise.all([
      lvAJednotka(supabase, nemId),
      supabase.rpc("navrhnout_vs", { p_nemovitost: nemId }),
      supabase.from("najemni_smlouva").select("den_splatnosti, kauce_castka, predpis_polozka(druh, popis, castka, perioda, platnost_do)")
        .eq("nemovitost_id", nemId).order("datum_od", { ascending: false }).limit(1).maybeSingle(),
    ]);
    jednotka = n; vs = v.data as string | null;
    if (p.data) posledni = { ...p.data, predpis_polozka: (p.data.predpis_polozka as (Polozka & { platnost_do: string | null })[]).filter((x) => !x.platnost_do) };
  }
  // zálohy a paušály ze služeb nemovitosti mají přednost před minulou smlouvou
  const sluzbyNem = nemId ? ((await supabase.from("sluzba_nemovitosti").select("id, sluzba, upresneni, zpusob, castka_najemce, perioda")
    .eq("nemovitost_id", nemId).is("platnost_do", null).in("zpusob", ["zaloha", "pausal"])).data ?? []) : [];
  const sluzbyNazvy = await nactiCiselnik(supabase, "sluzba");
  const predvyplnene: Polozka[] = sluzbyNem.length
    ? [...(posledni?.predpis_polozka.filter((x) => !x.druh.startsWith("zaloha_") && !x.druh.startsWith("pausal_")) ?? [{ druh: "najem", castka: "", perioda: "mesicne" }]),
       ...sluzbyNem.map((s) => {
         const druh = `${s.zpusob}_${s.sluzba}`;
         return { druh, popis: s.upresneni, castka: s.castka_najemce ?? "", perioda: s.perioda, sluzba_id: s.id, sluzba_nazev: nazevPolozky(druh, druhy, sluzbyNazvy) };
       })]
    : posledni?.predpis_polozka ?? [];

  const Pole = ({ name, label, type = "text", ...rest }: { name: string; label: string; type?: string; [k: string]: unknown }) => (
    <label className="block"><span className="stitek">{label}</span><input name={name} type={type} className="pole" {...rest} /></label>
  );

  return (
    <>
      <Nadpis titulek="Nová nájemní smlouva" podtitulek="Po výběru nemovitosti se předvyplní pronajímatel, VS a platby z minulé smlouvy. Vše jde změnit." />
      <Chyba text={chyba} />
      {(nem.length === 0 || (vl.data ?? []).length === 0) && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Nejdřív potřebujete aspoň jednu <Link href="/nemovitosti/nova" className="odkaz">nemovitost</Link> a jednoho <Link href="/vlastnici" className="odkaz">vlastníka</Link>.
        </p>
      )}
      {pronajato.length > 0 && (
        <div className="mb-4 max-w-3xl rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <b>Tahle jednotka je už pronajatá:</b>{" "}
          {pronajato.map((p) => {
            const o = p.najemni_smlouva_osoba.find((x) => x.role === "najemce")?.osoba;
            return `${o?.nazev_firmy ?? [o?.jmeno, o?.prijmeni].filter(Boolean).join(" ")} (VS ${p.variabilni_symbol}, od ${datum(p.datum_od)}${p.datum_do ? ` do ${datum(p.datum_do)}` : ", na dobu neurčitou"})`;
          }).join("; ")}.
          <div className="mt-1 text-amber-800">Další smlouvu můžete i tak uložit – např. sídlo firmy nebo sdílená kancelář.</div>
        </div>
      )}
      <FormularBezZtraty key={nemId} action={pridatSmlouvu} zpet="/smlouvy" className="karta max-w-3xl space-y-5">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">Co a kdo pronajímá</legend>
          <label className="block"><span className="stitek">Nemovitost</span>
            <HledatNemovitost name="nemovitost_id" moznosti={nem} vychozi={nemId} required navigace="/smlouvy/nova?nemovitost=" /></label>
          <label className="block"><span className="stitek">Pronajímatel</span>
            <select name="pronajimatel_id" required defaultValue={jednotka?.vlastnik ?? undefined} className="pole">
              {(vl.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.nazev}{v.zkratka ? ` (@${v.zkratka})` : ""}</option>)}
            </select></label>
        </fieldset>

        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Nájemník</legend>
          <label className="block sm:col-span-3"><span className="stitek">Vybrat z Adresáře</span>
            <HledatNemovitost name="osoba_id" moznosti={adresar} vychozi={osobaId} prazdna="– nový nájemník: vyplňte údaje níže –" placeholder="Hledat podle jména, firmy, IČO, telefonu…" />
            {spoluIds.map((x) => <input key={x} type="hidden" name="spolunajemnik_id" value={x} />)}
            {spoluIds.length > 0 && <span className="mt-1 block text-xs text-emerald-700">Spolunájemníci z formuláře ({spoluIds.length}) se ke smlouvě připojí automaticky.</span>}
            <span className="mt-1 block text-xs text-slate-500">Když nájemníka vyberete, pole níže se nevyplňují. Nový nájemník se po uložení sám zapíše do Adresáře.</span></label>
          <Pole name="jmeno" label="Jméno" />
          <Pole name="prijmeni" label="Příjmení" />
          <Pole name="nazev_firmy" label="nebo název firmy" />
          <Pole name="ico" label="IČO (u firmy / podnikatele)" inputMode="numeric" />
          <div className="self-end"><AresTlacitko mapovani={{ nazev: "nazev_firmy", adresa: "adresa", ico: "ico", dic: "dic" }} /></div>
          <Pole name="dic" label="DIČ" placeholder="CZ…" />
          <Pole name="cislo_uctu" label="Číslo účtu nájemníka" placeholder="123456789/0800" />
          <AdresaPole />
          <Pole name="email" label="E-mail" type="email" />
          <Pole name="telefon" label="Telefon" placeholder="+420…" />
          <label className="block"><span className="stitek">Upozorňovat přes</span>
            <select name="preferovany_kanal" className="pole"><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option></select></label>
        </fieldset>

        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Smlouva</legend>
          <div>
            <Pole name="variabilni_symbol" label="Variabilní symbol" required inputMode="numeric" maxLength={10} defaultValue={vs ?? undefined} />
            {vs && jednotka && <p className="mt-1 text-xs text-slate-500">LV {jednotka.lv} · jednotka {jednotka.kod} · {vs.slice(-1)}. smlouva</p>}
            {nemId && !vs && <p className="mt-1 text-xs text-amber-700">Návrh nejde – nemovitost (ani budova) nemá vyplněné LV.</p>}
          </div>
          <div>
            <Pole name="cislo_smlouvy" label="Číslo smlouvy" placeholder={jednotka ? cisloSmlouvy(dnesIso(), jednotka.lv, jednotka.kod) : "RRMMDD-LV-JJJ"} />
            <p className="mt-1 text-xs text-slate-500">Prázdné = vytvoří se z data začátku nájmu, LV a jednotky.</p>
          </div>
          <Pole name="den_splatnosti" label="Splatnost (den v měsíci)" type="number" min={1} max={31} defaultValue={posledni?.den_splatnosti ?? 15} />
          <Pole name="datum_od" label="Nájem od" type="date" required />
          <Pole name="datum_do" label="Nájem do (prázdné = neurčito)" type="date" />
          <KontrolaObdobi />
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="auto_prolongace" className="h-4 w-4" /> Automatická prolongace</label>
          <Pole name="kauce_castka" label="Kauce Kč" inputMode="decimal" defaultValue={posledni?.kauce_castka ?? undefined} />
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Platby – nájem a zálohy</legend>
          <PolozkyPredpisu vychozi={predvyplnene} druhy={druhy} />
          {sluzbyNem.length > 0 && <p className="mt-2 text-xs text-emerald-700">Zálohy a paušály jsou předvyplněné ze služeb nemovitosti ({sluzbyNem.length}). Částky jde upravit jen pro tuto smlouvu.</p>}
          <p className="mt-2 text-xs text-slate-500">Čtvrtletní, pololetní a roční položky se předepisují v měsíci začátku nájmu a pak po uplynutí periody.</p>
        </fieldset>

        <label className="block"><span className="stitek">Poznámka</span><textarea name="poznamka" rows={2} className="pole" /></label>
        <div className="flex gap-3"><Odeslat>Uložit smlouvu</Odeslat><Link href="/smlouvy" className="tlacitko-svetle">Zrušit</Link></div>
      </FormularBezZtraty>
    </>
  );
}
