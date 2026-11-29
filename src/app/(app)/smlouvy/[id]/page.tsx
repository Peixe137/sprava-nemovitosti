import Link from "next/link";
import { KontrolaObdobi } from "@/components/KontrolaObdobi";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { nactiCiselnik } from "@/lib/ciselnik";
import { nazevPolozky, DRUHY_MERIDEL } from "@/lib/format";
import { VyberCiselnik } from "@/components/VyberCiselnik";
import { STAVY_POHLEDAVKY, PERIODY, datum, mesic } from "@/lib/format";
import { Odeslat } from "@/components/Odeslat";
import { Chyba, Nadpis } from "@/components/Chyba";
import { doplnitPredpisy, prepocitatPlatby, zaplaceno, pridatPolozku, ukoncitPolozku, smazatPolozku, pridatKontakt, odebratKontakt, upravitPodminky, vratitKauci } from "../actions";
import { Castka } from "@/components/Castka";

export default async function DetailSmlouvy({ params, searchParams }: PageProps<"/smlouvy/[id]">) {
  const { id } = await params;
  const { chyba } = await searchParams;
  const supabase = await supabaseServer();
  const DRUHY_PREDPISU = await nactiCiselnik(supabase, "predpis");
  const { data: s } = await supabase.from("najemni_smlouva")
    .select("*, nemovitost(id, nazev), pronajimatel:pronajimatel_id(nazev), najemni_smlouva_osoba(role, funkce, poznamka, osoba(*))")
    .eq("id", id).maybeSingle();
  if (!s) notFound();

  const nemId = (s.nemovitost as { id: string } | null)?.id ?? s.nemovitost_id;
  const [predpis, pohledavky, protokoly, vyuctovani, sluzbyNem, sluzbyNazvy, meridlaNem] = await Promise.all([
    supabase.from("predpis_polozka").select("*").eq("smlouva_id", id).order("platnost_od"),
    supabase.from("pohledavka").select("*").eq("smlouva_id", id).order("obdobi", { ascending: false }),
    supabase.from("predavaci_protokol").select("id, druh, datum").eq("smlouva_id", id).order("datum"),
    supabase.from("vyuctovani").select("id, obdobi_od, obdobi_do, vysledek, stav, lhuta_dorucit").eq("smlouva_id", id).order("obdobi_od", { ascending: false }),
    supabase.from("sluzba_nemovitosti").select("id, sluzba, upresneni, zpusob, castka_najemce, perioda, meridlo_id").eq("nemovitost_id", nemId).is("platnost_do", null).order("sluzba"),
    nactiCiselnik(supabase, "sluzba"),
    supabase.from("meridlo").select("id, druh, vyrobni_cislo, umisteni").eq("nemovitost_id", nemId).eq("aktivni", true),
  ]);
  const sluzby = sluzbyNem.data ?? [];
  const nazevSluzby = (sid: string | null) => { const x = sluzby.find((y) => y.id === sid); return x ? sluzbyNazvy[x.sluzba] ?? x.sluzba : null; };
  const dnes = new Date().toISOString().slice(0, 10);
  const dluh = (pohledavky.data ?? []).filter((p) => ["otevrena", "castecne"].includes(p.stav) && p.splatnost < dnes)
    .reduce((a, p) => a + Number(p.castka) - Number(p.uhrazeno), 0);
  type Os = { role: string; funkce: string | null; poznamka: string | null; osoba: { id: string; jmeno: string | null; prijmeni: string | null; nazev_firmy: string | null; email: string | null; telefon: string | null; preferovany_kanal: string } };
  const osoby = (s.najemni_smlouva_osoba as Os[]).sort((a, b) => (a.role === "najemce" ? -1 : 0) - (b.role === "najemce" ? -1 : 0));
  const ROLE: Record<string, string> = { najemce: "Nájemce", spolunajemce: "Spolunájemce", rucitel: "Ručitel", kontakt: "Kontakt" };
  const pristiMesic = (() => { const d = new Date(); d.setMonth(d.getMonth() + 1, 1); return d.toISOString().slice(0, 10); })();
  const tento = dnes.slice(0, 7);

  return (
    <>
      <Nadpis titulek={`Smlouva VS ${s.variabilni_symbol}`}
        podtitulek={`${s.cislo_smlouvy ? `č. ${s.cislo_smlouvy} · ` : ""}${s.nemovitost?.nazev} · pronajímatel ${s.pronajimatel?.nazev}`}
        akce={<div className="flex flex-wrap gap-2">
          <form action={doplnitPredpisy.bind(null, id)}><button className="tlacitko-svetle">Doplnit platby do aktuálního měsíce</button></form>
          <form action={prepocitatPlatby.bind(null, id)}><Odeslat svetle>Přepočítat platby podle předpisu</Odeslat></form>
        </div>} />
      <Chyba text={chyba} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <section className="karta text-sm">
            <h2 className="mb-3 font-semibold">Nájemník a kontakty</h2>
            <ul className="space-y-3">
              {osoby.map((o) => (
                <li key={o.osoba.id} className="group">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{o.osoba.nazev_firmy ?? `${o.osoba.jmeno ?? ""} ${o.osoba.prijmeni ?? ""}`}</span>
                    <span className="text-xs text-slate-500">{o.funkce ?? ROLE[o.role]}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3">
                    {o.osoba.telefon && <a href={`tel:${o.osoba.telefon.replace(/\s/g, "")}`} className="odkaz">☎ {o.osoba.telefon}</a>}
                    {o.osoba.email && <a href={`mailto:${o.osoba.email}`} className="odkaz">✉ {o.osoba.email}</a>}
                    {!o.osoba.telefon && !o.osoba.email && <span className="text-slate-400">bez kontaktu</span>}
                  </div>
                  {o.poznamka && <div className="text-xs text-slate-500">{o.poznamka}</div>}
                  {o.role === "najemce" ? <div className="text-xs text-slate-500">upozornění přes: {o.osoba.preferovany_kanal}</div>
                    : <form action={odebratKontakt.bind(null, id, o.osoba.id)}><button className="text-xs text-slate-400 hover:text-red-700">odebrat</button></form>}
                </li>))}
            </ul>
            <details className="mt-4 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-blue-700">+ Přidat kontaktní osobu</summary>
              <form action={pridatKontakt.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-2">
                <input name="jmeno" placeholder="Jméno" className="pole" />
                <input name="prijmeni" placeholder="Příjmení" className="pole" />
                <input name="funkce" placeholder="Funkce (vedoucí pobočky, účetní…)" className="pole sm:col-span-2" />
                <input name="telefon" placeholder="Telefon" className="pole" />
                <input name="email" type="email" placeholder="E-mail" className="pole" />
                <select name="role" className="pole"><option value="kontakt">Kontakt</option><option value="spolunajemce">Spolunájemce</option><option value="rucitel">Ručitel</option></select>
                <input name="poznamka" placeholder="Co má na starosti" className="pole" />
                <div className="sm:col-span-2"><Odeslat>Přidat</Odeslat></div>
              </form>
            </details>
          </section>
          <section className="karta text-sm">
            <h2 className="mb-3 font-semibold">Podmínky</h2>
            <dl className="space-y-2">
              <div><dt className="stitek">Období</dt><dd>{datum(s.datum_od)} – {s.datum_do ? datum(s.datum_do) : "doba neurčitá"}{s.auto_prolongace && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">automatická prolongace</span>}</dd></div>
              <div><dt className="stitek">Splatnost</dt><dd>{s.den_splatnosti}. den v měsíci{s.splatnost_predem ? " (předem)" : ""}</dd></div>
              <div><dt className="stitek">Kauce</dt><dd>{Number(s.kauce_castka) > 0 ? (<>
                <Castka v={s.kauce_castka} />{" "}
                {s.kauce_vracena_dne ? <span className="text-xs text-slate-500">· vrácena {datum(s.kauce_vracena_dne)}</span>
                  : s.kauce_prijata_dne ? <span className="text-xs plus">· složena {datum(s.kauce_prijata_dne)}</span>
                  : <span className="text-xs text-amber-700">· čeká na zaplacení (v Platbách)</span>}
                {s.kauce_prijata_dne && (
                  <form action={vratitKauci.bind(null, id)} className="mt-1 flex items-center gap-2 text-xs">
                    {s.kauce_vracena_dne ? <><input type="hidden" name="zrusit" value="1" /><button className="text-slate-500 hover:underline">zrušit vrácení</button></>
                      : <><input type="date" name="datum" defaultValue={dnes} className="pole w-auto py-0.5 text-xs" /><button className="rounded-md border border-slate-300 px-2 py-0.5 hover:bg-slate-50">Kauce vrácena</button></>}
                  </form>)}
              </>) : "–"}</dd></div>
              <div><dt className="stitek">Nemovitost</dt><dd><Link href={`/nemovitosti/${s.nemovitost?.id}`} className="odkaz">{s.nemovitost?.nazev}</Link></dd></div>
            </dl>
            <details className="mt-4 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-blue-700">Upravit podmínky (VS, období, splatnost, kauce)</summary>
              <form action={upravitPodminky.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-2">
                <label className="block sm:col-span-2"><span className="stitek">Variabilní symbol (LV + č.p. + jednotka, max. 10 číslic)</span>
                  <input name="variabilni_symbol" required inputMode="numeric" pattern="[0-9 ]{1,13}" defaultValue={s.variabilni_symbol} className="pole font-mono" /></label>
                <label className="block"><span className="stitek">Začátek</span><input type="date" name="datum_od" required defaultValue={s.datum_od} className="pole" /></label>
                <label className="block"><span className="stitek">Konec (prázdné = neurčito)</span><input type="date" name="datum_do" defaultValue={s.datum_do ?? ""} className="pole" /></label>
                <KontrolaObdobi />
                <label className="block"><span className="stitek">Den splatnosti v měsíci</span><input type="number" name="den_splatnosti" min={1} max={31} required defaultValue={s.den_splatnosti} className="pole" /></label>
                <label className="block"><span className="stitek">Kauce (Kč)</span><input name="kauce_castka" inputMode="decimal" defaultValue={s.kauce_castka ?? ""} className="pole" /></label>
                <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="auto_prolongace" defaultChecked={s.auto_prolongace} className="h-4 w-4" /> Automatická prolongace (upozornit 2 měsíce před koncem)</label>
                <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="splatnost_predem" defaultChecked={!!s.splatnost_predem} />
                  Platí se předem (splatnost v tom měsíci, za který se platí); jinak až v následujícím měsíci</label>
                <p className="text-xs text-slate-500 sm:col-span-2">Po uložení se platby přepočítají: nezaplacené dostanou novou splatnost, už zaplacené částky zůstanou.</p>
                <div className="sm:col-span-2"><Odeslat>Uložit podmínky</Odeslat></div>
              </form>
            </details>
          </section>
          <section className="karta text-sm">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Služby a měřidla nemovitosti</h2>
              <Link href={`/nemovitosti/${nemId}#sluzby`} className="text-xs text-blue-700 hover:underline">upravit u nemovitosti →</Link>
            </div>
            {sluzby.length === 0 && (meridlaNem.data ?? []).length === 0 ? <p className="text-slate-500">U nemovitosti zatím nejsou zapsané služby ani měřidla.</p> : (
              <ul className="space-y-1">
                {sluzby.map((x) => (
                  <li key={x.id} className="flex justify-between gap-2"><span>{sluzbyNazvy[x.sluzba] ?? x.sluzba}{x.upresneni ? ` (${x.upresneni})` : ""}</span>
                    <span className="text-xs text-slate-500">{({ zaloha: "záloha", pausal: "paušál", vlastnik: "nese vlastník", najemce_primo: "nájemník přímo" } as Record<string, string>)[x.zpusob]}{x.castka_najemce != null ? ` · výchozí ${x.castka_najemce} Kč` : ""}</span></li>))}
                {(meridlaNem.data ?? []).map((m) => (
                  <li key={m.id} className="flex justify-between gap-2 text-slate-600"><span>{DRUHY_MERIDEL[m.druh] ?? m.druh} {m.vyrobni_cislo ?? ""}</span>
                    <Link href={`/meridla/${m.id}`} className="text-xs odkaz">odečty</Link></li>))}
              </ul>)}
            <p className="mt-2 text-xs text-slate-500">Stavy měřidel při převzetí a předání zapíšete předávacím protokolem.</p>
          </section>
          <section className="karta text-sm">
            <h2 className="mb-3 font-semibold">Předpis plateb</h2>
            <ul className="divide-y divide-slate-100">
              {(predpis.data ?? []).map((p) => {
                const skoncila = p.platnost_do && p.platnost_do < dnes;
                return (
                  <li key={p.id} className={`py-2 ${skoncila ? "text-slate-400" : ""}`}>
                    <div className="flex justify-between gap-2">
                      <span>{nazevPolozky(p.druh, DRUHY_PREDPISU, sluzbyNazvy)}{p.popis ? ` – ${p.popis}` : ""}
                        {p.sluzba_id && <span className="ml-1 rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700" title="navázáno na službu nemovitosti">služba nemovitosti</span>}</span>
                      <span className="whitespace-nowrap"><Castka v={p.castka} /> <span className="text-xs text-slate-500">{PERIODY[p.perioda] ?? ""}</span></span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>od {datum(p.platnost_od)}{p.platnost_do ? ` do ${datum(p.platnost_do)}` : ""}</span>
                      {!p.platnost_do && (
                        <details className="text-right"><summary className="cursor-pointer text-blue-700">ukončit / smazat</summary>
                          <form action={ukoncitPolozku.bind(null, id, p.id)} className="mt-1 flex items-center justify-end gap-1">
                            <span>poslední měsíc</span><input type="month" name="do" defaultValue={tento} className="pole w-36 py-1" />
                            <button className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Ukončit</button>
                          </form>
                          <form action={smazatPolozku.bind(null, id, p.id)} className="mt-1"><button className="text-slate-400 hover:text-red-700">smazat úplně (zadaná omylem – platby se přepočítají)</button></form>
                        </details>)}
                    </div>
                  </li>);
              })}
            </ul>
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-blue-700">+ Přidat položku / změnit nájem</summary>
              <form action={pridatPolozku.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-2">
                <VyberCiselnik name="druh" moznosti={DRUHY_PREDPISU} />
                {sluzby.length > 0 && (
                  <label className="block sm:col-span-2"><span className="stitek">Patří ke službě nemovitosti (pro vyúčtování)</span>
                    <select name="sluzba_id" defaultValue="" className="pole"><option value="">– žádná (nájem, jiné) –</option>
                      {sluzby.map((x) => <option key={x.id} value={x.id}>{sluzbyNazvy[x.sluzba] ?? x.sluzba}{x.upresneni ? ` (${x.upresneni})` : ""} – výchozí {x.castka_najemce ?? "–"} Kč {PERIODY[x.perioda]}</option>)}
                    </select>
                    <span className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" name="i_vychozi" /> částku uložit i jako výchozí u nemovitosti (pro další nájmy)</span></label>)}
                <input name="popis" placeholder="upřesnění" className="pole" />
                <input name="castka" required placeholder="Kč" inputMode="decimal" className="pole" />
                <select name="perioda" className="pole">{Object.entries(PERIODY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <label className="block sm:col-span-2"><span className="stitek">Platí od měsíce</span><input type="date" name="platnost_od" defaultValue={pristiMesic} className="pole" /></label>
                <p className="text-xs text-slate-500 sm:col-span-2">Při změně nájmu starou položku ukončete (nebo smažte, pokud byla zadaná špatně) a přidejte novou. Platby se pak samy přepočítají – už zaplacené částky zůstanou a rozdělí se od nejstarší.</p>
                <div className="sm:col-span-2"><Odeslat>Přidat</Odeslat></div>
              </form>
            </details>
          </section>
        </div>

        <section id="platby" className="karta overflow-x-auto lg:col-span-2 scroll-mt-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Platby</h2>
            {dluh > 0 && <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-medium text-red-700">Dluh <Castka v={dluh} /></span>}
          </div>
          {(pohledavky.data ?? []).length === 0 ? <p className="text-sm text-slate-500">Zatím žádné platby.</p> : (
            <table className="tabulka">
              <thead><tr><th>Měsíc</th><th>Splatnost</th><th className="text-right">Částka</th><th className="text-right">Uhrazeno</th><th>Stav</th><th></th></tr></thead>
              <tbody>{(pohledavky.data ?? []).map((p) => {
                const zbyva = Number(p.castka) - Number(p.uhrazeno);
                const poSplatnosti = zbyva > 0 && p.splatnost < dnes;
                return (
                  <tr key={p.id}>
                    <td>{p.druh === "kauce" ? <b>Kauce</b> : p.druh === "vyuctovani" ? <b>Vyúčtování služeb</b> : mesic(p.obdobi)}</td>
                    <td className={poSplatnosti ? "font-medium text-red-700" : ""}>{datum(p.splatnost)}</td>
                    <td className="text-right"><Castka v={p.castka} /></td>
                    <td className="text-right"><Castka v={p.uhrazeno} /></td>
                    <td>{STAVY_POHLEDAVKY[p.stav]}</td>
                    <td className="text-right">
                      {zbyva > 0 && (
                        <form action={zaplaceno.bind(null, id, p.id, zbyva)} className="flex items-center justify-end gap-2">
                          <input name="castka" placeholder={String(zbyva)} inputMode="decimal" className="pole w-24 py-1" />
                          <button className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">Zaplaceno</button>
                        </form>)}
                    </td>
                  </tr>);
              })}</tbody>
            </table>
          )}
          <p className="mt-3 text-xs text-slate-500">Platby se zatím zapisují ručně. Po připojení banky nebo po nahrání bankovního výpisu (Finance → Platby) se budou zapisovat a párovat automaticky podle variabilního symbolu.</p>
        </section>

        <section className="karta text-sm">
          <h2 className="mb-3 font-semibold">Předávací protokoly</h2>
          {(protokoly.data ?? []).length === 0 ? <p className="mb-3 text-slate-500">Zatím žádný protokol.</p> : (
            <ul className="mb-3 space-y-1">{(protokoly.data ?? []).map((p) => (
              <li key={p.id}><Link href={`/smlouvy/${id}/protokol/${p.id}`} className="odkaz">{p.druh === "prevzeti" ? "Převzetí" : "Předání (vrácení)"} {datum(p.datum)}</Link></li>))}</ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href={`/smlouvy/${id}/protokol/novy?druh=prevzeti`} className="tlacitko-svetle">+ Převzetí</Link>
            <Link href={`/smlouvy/${id}/protokol/novy?druh=predani`} className="tlacitko-svetle">+ Předání (konec nájmu)</Link>
          </div>
          <p className="mt-2 text-xs text-slate-500">Stavy měřidel z protokolu se uloží jako počáteční / konečné odečty.</p>
        </section>

        <section className="karta text-sm lg:col-span-2">
          <h2 className="mb-3 font-semibold">Vyúčtování služeb</h2>
          {(vyuctovani.data ?? []).length === 0 ? <p className="mb-3 text-slate-500">Zatím žádné vyúčtování.</p> : (
            <table className="tabulka mb-3">
              <thead><tr><th>Období</th><th className="text-right">Výsledek</th><th>Stav</th><th>Doručit do</th></tr></thead>
              <tbody>{(vyuctovani.data ?? []).map((v) => (
                <tr key={v.id}>
                  <td><Link href={`/smlouvy/${id}/vyuctovani/${v.id}`} className="odkaz">{datum(v.obdobi_od)} – {datum(v.obdobi_do)}</Link></td>
                  <td className="text-right">{Number(v.vysledek) > 0 ? "nedoplatek " : Number(v.vysledek) < 0 ? "přeplatek " : ""}<Castka v={Math.abs(Number(v.vysledek))} /></td>
                  <td>{v.stav === "rozpracovano" ? "rozpracováno" : v.stav === "odeslano" ? "odesláno" : "vyrovnáno"}</td>
                  <td className={v.stav === "rozpracovano" && v.lhuta_dorucit < dnes ? "font-medium text-red-700" : ""}>{datum(v.lhuta_dorucit)}</td>
                </tr>))}</tbody>
            </table>
          )}
          <Link href={`/smlouvy/${id}/vyuctovani/nove`} className="tlacitko-svetle">+ Nové vyúčtování</Link>
          <p className="mt-2 text-xs text-slate-500">Zálohy z plateb, náklady označené k přeúčtování, rozpočítání podle odečtů měřidel nebo plochy. Zákonná lhůta: do 4 měsíců po skončení období.</p>
        </section>
      </div>
    </>
  );
}
