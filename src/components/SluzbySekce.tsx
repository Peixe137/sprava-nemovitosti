import { supabaseServer } from "@/lib/supabase/server";
import { Odeslat } from "@/components/Odeslat";
import { VyberCiselnik } from "@/components/VyberCiselnik";
import { nactiCiselnik } from "@/lib/ciselnik";
import { korun, KOMODITY, PERIODY, ZPUSOBY_SLUZBY, KLICE_SLUZBY, DRUHY_MERIDEL, datum } from "@/lib/format";
import { pridatSluzbu, upravitSluzbu, ukoncitSluzbu, smazatSluzbu } from "@/app/(app)/nemovitosti/sluzby-actions";

type S = {
  id: string; nemovitost_id: string; sluzba: string; upresneni: string | null; dodavatel_id: string | null; naklad_mesicne: number | null; zpusob: string;
  castka_najemce: number | null; perioda: string; meridlo_id: string | null; odberne_misto_id: string | null; klic: string;
  platnost_od: string | null; platnost_do: string | null; poznamka: string | null;
};
const NA_MESIC: Record<string, number> = { mesicne: 1, ctvrtletne: 3, pololetne: 6, rocne: 12 };
const BARVA: Record<string, string> = {
  zaloha: "bg-blue-50 text-blue-800", pausal: "bg-violet-50 text-violet-800", vlastnik: "bg-slate-100 text-slate-700", najemce_primo: "bg-amber-50 text-amber-800",
};
const ZKRATKA: Record<string, string> = { zaloha: "záloha – vyúčtovat", pausal: "paušál", vlastnik: "nese vlastník", najemce_primo: "nájemník přímo" };

/** Služby a energie nemovitosti/jednotky – hlavní evidence (předpis SVJ, energie, internet…). Smlouvy z ní přebírají zálohy. */
export async function SluzbySekce({ nemovitostId, budovaId }: { nemovitostId: string; budovaId?: string | null }) {
  const supabase = await supabaseServer();
  const [sl, mer, om, dod, SLUZBY, budovy] = await Promise.all([
    supabase.from("sluzba_nemovitosti").select("*").eq("nemovitost_id", nemovitostId).order("platnost_do", { nullsFirst: true }).order("sluzba"),
    supabase.from("meridlo").select("id, druh, vyrobni_cislo, umisteni").in("nemovitost_id", [nemovitostId, ...(budovaId ? [budovaId] : [])]).eq("aktivni", true),
    supabase.from("odberne_misto").select("id, komodita, ean_eic").in("nemovitost_id", [nemovitostId, ...(budovaId ? [budovaId] : [])]).is("platnost_do", null),
    supabase.from("osoba").select("id, nazev_firmy, prijmeni, jmeno").is("firma_id", null)
      .or('je_dodavatel.eq.true,kategorie.ov.{"Dodavatel energií","Dodavatel služeb","SVJ","Správce"}').order("nazev_firmy"),
    nactiCiselnik(supabase, "sluzba"),
    budovaId ? supabase.from("sluzba_nemovitosti").select("sluzba, zpusob").eq("nemovitost_id", budovaId).is("platnost_do", null) : Promise.resolve({ data: [] }),
  ]);
  const sluzby = (sl.data ?? []) as S[];
  const meridla = mer.data ?? [], mista = om.data ?? [], dodavatele = dod.data ?? [];
  const jmeno = (id: string | null) => { const o = dodavatele.find((x) => x.id === id); return o ? o.nazev_firmy ?? `${o.prijmeni ?? ""} ${o.jmeno ?? ""}`.trim() : null; };
  const platne = sluzby.filter((s) => !s.platnost_do);
  const platimeMes = platne.reduce((a, s) => a + Number(s.naklad_mesicne ?? 0), 0);
  const odNajemceMes = platne.filter((s) => s.zpusob === "zaloha" || s.zpusob === "pausal").reduce((a, s) => a + Number(s.castka_najemce ?? 0) / NA_MESIC[s.perioda], 0);

  const formular = (akce: (f: FormData) => Promise<void>, v?: S, tlacitko = "Přidat službu") => (
    <form action={akce} className="grid gap-2 text-sm sm:grid-cols-4">
      <label className="block"><span className="stitek">Služba</span><VyberCiselnik name="sluzba" moznosti={SLUZBY} vychozi={v?.sluzba ?? "elektrina"} /></label>
      <label className="block"><span className="stitek">Upřesnění</span><input name="upresneni" defaultValue={v?.upresneni ?? ""} placeholder="např. 2 osoby, podle předpisu SVJ" className="pole" /></label>
      <label className="block"><span className="stitek">Komu platíme (SVJ, dodavatel)</span>
        <select name="dodavatel_id" defaultValue={v?.dodavatel_id ?? ""} className="pole"><option value="">–</option>
          {dodavatele.map((o) => <option key={o.id} value={o.id}>{o.nazev_firmy ?? `${o.prijmeni ?? ""} ${o.jmeno ?? ""}`}</option>)}</select></label>
      <label className="block"><span className="stitek">Platíme měsíčně (Kč)</span><input name="naklad_mesicne" inputMode="decimal" defaultValue={v?.naklad_mesicne ?? ""} placeholder="předpis SVJ / záloha dodavateli" className="pole" /></label>
      <label className="block sm:col-span-2"><span className="stitek">Nájemník</span>
        <select name="zpusob" defaultValue={v?.zpusob ?? "zaloha"} className="pole">{Object.entries(ZPUSOBY_SLUZBY).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
      <label className="block"><span className="stitek">Částka nájemníka (Kč)</span><input name="castka_najemce" inputMode="decimal" defaultValue={v?.castka_najemce ?? ""} placeholder="výchozí do smlouvy" className="pole" /></label>
      <label className="block"><span className="stitek">Perioda</span>
        <select name="perioda" defaultValue={v?.perioda ?? "mesicne"} className="pole">{Object.entries(PERIODY).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
      <label className="block"><span className="stitek">Měřidlo</span>
        <select name="meridlo_id" defaultValue={v?.meridlo_id ?? ""} className="pole"><option value="">–</option>
          {meridla.map((m) => <option key={m.id} value={m.id}>{DRUHY_MERIDEL[m.druh] ?? m.druh} {m.vyrobni_cislo ?? ""} {m.umisteni ? `(${m.umisteni})` : ""}</option>)}</select></label>
      <label className="block"><span className="stitek">Odběrné místo (EAN/EIC)</span>
        <select name="odberne_misto_id" defaultValue={v?.odberne_misto_id ?? ""} className="pole"><option value="">–</option>
          {mista.map((o) => <option key={o.id} value={o.id}>{KOMODITY[o.komodita] ?? o.komodita} {o.ean_eic ?? ""}</option>)}</select></label>
      <label className="block"><span className="stitek">Rozúčtování</span>
        <select name="klic" defaultValue={v?.klic ?? "spotreba"} className="pole">{Object.entries(KLICE_SLUZBY).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
      <label className="block"><span className="stitek">Platí od</span><input type="date" name="platnost_od" defaultValue={v?.platnost_od ?? ""} className="pole" /></label>
      <label className="block sm:col-span-3"><span className="stitek">Poznámka</span><input name="poznamka" defaultValue={v?.poznamka ?? ""} className="pole" /></label>
      <div className="flex items-end"><Odeslat className="w-full justify-center">{tlacitko}</Odeslat></div>
    </form>
  );

  return (
    <section id="sluzby" className="karta overflow-x-auto lg:col-span-3">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Služby, energie a předpis plateb</h2>
        <span className="text-xs text-slate-500">Platíme {korun(platimeMes)} měsíčně · od nájemníka výchozí {korun(odNajemceMes)} měsíčně</span>
      </div>
      <p className="mb-3 text-xs text-slate-500">Hlavní evidence služeb nemovitosti (předpis SVJ – fond oprav, úklid, výtah…, energie, internet). Nová nájemní smlouva z nich převezme zálohy a paušály.</p>
      {sluzby.length === 0 ? <p className="mb-4 text-sm text-slate-500">Zatím žádné služby.</p> : (
        <table className="tabulka mb-4 text-sm">
          <thead><tr><th>Služba</th><th>Komu platíme</th><th className="text-right">Platíme / měs.</th><th>Nájemník</th><th className="text-right">Nájemník platí</th><th>Měřidlo / EAN</th><th></th></tr></thead>
          <tbody>{sluzby.map((s) => {
            const m = meridla.find((x) => x.id === s.meridlo_id), o = mista.find((x) => x.id === s.odberne_misto_id);
            return [
              <tr key={s.id} className={s.platnost_do ? "opacity-50" : ""}>
                <td><b>{SLUZBY[s.sluzba] ?? s.sluzba}</b>{s.upresneni && <div className="text-xs text-slate-500">{s.upresneni}</div>}
                  {s.platnost_do && <div className="text-xs">ukončeno {datum(s.platnost_do)}</div>}</td>
                <td>{jmeno(s.dodavatel_id) ?? "–"}</td>
                <td className="text-right tabular-nums">{s.naklad_mesicne != null ? korun(s.naklad_mesicne) : "–"}</td>
                <td><span className={`rounded-full px-2 py-0.5 text-xs ${BARVA[s.zpusob]}`}>{ZKRATKA[s.zpusob]}</span>
                  {s.zpusob === "zaloha" && <div className="text-xs text-slate-500">{KLICE_SLUZBY[s.klic]}</div>}</td>
                <td className="text-right tabular-nums">{s.castka_najemce != null ? <>{korun(s.castka_najemce)}<div className="text-xs text-slate-500">{PERIODY[s.perioda]}</div></> : "–"}</td>
                <td className="text-xs">{m ? `${DRUHY_MERIDEL[m.druh] ?? m.druh} ${m.vyrobni_cislo ?? ""}` : ""}{o ? <div>{o.ean_eic}</div> : ""}{!m && !o && "–"}</td>
                <td className="whitespace-nowrap text-right text-xs">
                  {!s.platnost_do && <form action={ukoncitSluzbu.bind(null, nemovitostId, s.id)} className="inline"><button className="text-slate-500 hover:underline">ukončit</button></form>}
                  <form action={smazatSluzbu.bind(null, nemovitostId, s.id)} className="ml-2 inline"><button className="text-slate-400 hover:text-red-700">smazat</button></form>
                </td>
              </tr>,
              <tr key={s.id + "-u"}><td colSpan={7} className="pt-0 pb-3">
                <details><summary className="cursor-pointer text-xs text-blue-700">upravit</summary>
                  <div className="mt-2">{formular(upravitSluzbu.bind(null, nemovitostId, s.id), s, "Uložit")}</div></details>
              </td></tr>,
            ];
          })}</tbody>
        </table>)}
      {(budovy.data ?? []).length > 0 && (
        <p className="mb-3 text-xs text-slate-500">Budova má navíc vlastní služby (společné prostory): {(budovy.data ?? []).map((b) => SLUZBY[b.sluzba] ?? b.sluzba).join(", ")} – rozúčtují se ve vyúčtování.</p>)}
      <details>
        <summary className="cursor-pointer text-sm text-blue-700">+ Přidat službu (energie, fond oprav, úklid, internet…)</summary>
        <div className="mt-3">{formular(pridatSluzbu.bind(null, nemovitostId))}</div>
      </details>
    </section>
  );
}
