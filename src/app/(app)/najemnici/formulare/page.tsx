import Link from "next/link";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { Chyba, Nadpis } from "@/components/Chyba";
import { Odeslat } from "@/components/Odeslat";
import { HledatNemovitost } from "@/components/HledatNemovitost";
import { KopirovatOdkaz } from "@/components/KopirovatOdkaz";
import { moznostiNemovitosti } from "@/lib/vyberNemovitosti";
import { datum } from "@/lib/format";
import { vytvoritOdkaz, zrusitOdkaz, prodlouzitOdkaz, zpracovatFormular } from "./actions";

type Os = { jmeno?: string; prijmeni?: string; funkce?: string; email?: string; telefon?: string; datum_narozeni?: string };
type D = Os & { typ: string; nazev_firmy?: string; ico?: string; dic?: string; adresa?: string; cislo_uctu?: string; preferovany_kanal?: string; poznamka?: string; spolunajemnici?: Os[]; kontakty?: Os[] };
type F = { id: string; token: string; nemovitost_id: string | null; poznamka: string | null; platny_do: string; stav: string; data: D | null; vyplneno: string | null; osoba_id: string | null; vytvoreno: string; nemovitost: { nazev: string } | null };

const STAV: Record<string, [string, string]> = {
  cekame: ["Čeká na vyplnění", "bg-amber-50 text-amber-800"], vyplneno: ["Vyplněno – zkontrolovat", "bg-blue-50 text-blue-800"],
  zpracovano: ["Zpracováno", "bg-emerald-50 text-emerald-800"], zruseno: ["Zrušeno", "bg-slate-100 text-slate-600"],
};

/** Odkazy na formulář pro nové nájemníky a vyplněné údaje ke zpracování. */
export default async function Formulare({ searchParams }: PageProps<"/najemnici/formulare">) {
  const sp = await searchParams;
  const nemId = typeof sp.nemovitost === "string" ? sp.nemovitost : "";
  const supabase = await supabaseServer();
  const [{ data }, moznosti] = await Promise.all([
    supabase.from("formular_najemnika").select("id, token, nemovitost_id, poznamka, platny_do, stav, data, vyplneno, osoba_id, vytvoreno, nemovitost(nazev)").order("vytvoreno", { ascending: false }).limit(100),
    moznostiNemovitosti(supabase, { vcetneArchivu: false }),
  ]);
  const h = await headers();
  const zaklad = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const dnes = new Date().toISOString().slice(0, 10);
  const radky = ((data ?? []) as unknown as F[]).sort((a, b) => Number(b.stav === "vyplneno") - Number(a.stav === "vyplneno"));
  const jmeno = (d: Os & { nazev_firmy?: string }) => d.nazev_firmy || [d.jmeno, d.prijmeni].filter(Boolean).join(" ");

  return (
    <>
      <Nadpis titulek="Formuláře pro nájemníky" podtitulek="Pošlete novému nájemníkovi odkaz – údaje vyplní sám, vy je zkontrolujete a jedním kliknutím založíte nájemníka a smlouvu." />
      <Chyba text={typeof sp.chyba === "string" ? sp.chyba : undefined} />
      <form action={vytvoritOdkaz} className="karta mb-6 grid gap-3 text-sm sm:grid-cols-[2fr_1fr_2fr_auto]">
        <label className="block"><span className="stitek">Nemovitost / jednotka</span>
          <HledatNemovitost name="nemovitost_id" moznosti={moznosti} vychozi={nemId} prazdna="– bez nemovitosti –" /></label>
        <label className="block"><span className="stitek">Platnost odkazu</span>
          <select name="dni" defaultValue="14" className="pole"><option value="3">3 dny</option><option value="7">7 dní</option><option value="14">14 dní</option><option value="30">30 dní</option></select></label>
        <label className="block"><span className="stitek">Poznámka (vidíte jen vy)</span><input name="poznamka" placeholder="např. pan Novák z inzerátu" className="pole" /></label>
        <div className="flex items-end"><Odeslat>+ Vytvořit odkaz</Odeslat></div>
      </form>

      {radky.length === 0 ? <p className="karta text-sm text-slate-500">Zatím žádné odkazy.</p> : (
        <div className="space-y-3">{radky.map((r) => {
          const url = `${zaklad}/f/${r.token}`;
          const prosly = r.stav === "cekame" && r.platny_do < dnes;
          const [stavText, stavBarva] = prosly ? ["Platnost vypršela", "bg-red-50 text-red-700"] : STAV[r.stav];
          const d = r.data;
          return (
            <section key={r.id} id={`f-${r.id}`} className={`karta scroll-mt-4 text-sm ${sp.novy === r.id ? "ring-2 ring-blue-400" : ""}`}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${stavBarva}`}>{stavText}</span>
                  <b>{d ? jmeno(d) : r.poznamka ?? "Nový nájemník"}</b>
                  {r.nemovitost && r.nemovitost_id && <Link href={`/nemovitosti/${r.nemovitost_id}`} className="odkaz">{r.nemovitost.nazev}</Link>}
                </div>
                <span className="text-xs text-slate-500">vytvořeno {datum(r.vytvoreno.slice(0, 10))}{r.stav === "cekame" ? ` · platí do ${datum(r.platny_do)}` : ""}{r.vyplneno ? ` · vyplněno ${datum(r.vyplneno.slice(0, 10))}` : ""}</span>
              </div>
              {r.stav === "cekame" && !prosly && <KopirovatOdkaz url={url} />}
              {d && (
                <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-3">
                  {[["Typ", d.typ === "PO" ? "Firma" : "Fyzická osoba"], ["IČO / DIČ", [d.ico, d.dic].filter(Boolean).join(" / ")], ["Jméno", [d.jmeno, d.prijmeni].filter(Boolean).join(" ")],
                    ["Datum narození", d.datum_narozeni ? datum(d.datum_narozeni) : ""], ["Adresa", d.adresa], ["E-mail", d.email], ["Telefon", d.telefon],
                    ["Číslo účtu", d.cislo_uctu], ["Kontakt přes", d.preferovany_kanal]].filter(([, v]) => v).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd>{v}</dd></div>))}
                  {(d.spolunajemnici ?? []).length > 0 && <div className="sm:col-span-3"><dt className="text-xs text-slate-500">Spolunájemníci</dt>
                    <dd>{d.spolunajemnici!.map((s) => [jmeno(s), s.datum_narozeni && `nar. ${datum(s.datum_narozeni)}`, s.email, s.telefon].filter(Boolean).join(", ")).join(" · ")}</dd></div>}
                  {(d.kontakty ?? []).length > 0 && <div className="sm:col-span-3"><dt className="text-xs text-slate-500">Kontaktní osoby</dt>
                    <dd>{d.kontakty!.map((s) => [jmeno(s), s.funkce, s.email, s.telefon].filter(Boolean).join(", ")).join(" · ")}</dd></div>}
                  {d.poznamka && <div className="sm:col-span-3"><dt className="text-xs text-slate-500">Poznámka nájemníka</dt><dd className="whitespace-pre-line">{d.poznamka}</dd></div>}
                </dl>)}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {r.stav === "vyplneno" && <form action={zpracovatFormular.bind(null, r.id)}><Odeslat>Založit nájemníka a smlouvu →</Odeslat></form>}
                {r.stav === "zpracovano" && r.osoba_id && <>
                  <Link href={`/osoby/${r.osoba_id}`} className="odkaz">nájemník v Adresáři</Link>
                  <Link href={`/smlouvy/nova?osoba=${r.osoba_id}${r.nemovitost_id ? `&nemovitost=${r.nemovitost_id}` : ""}`} className="odkaz">nová smlouva</Link></>}
                {(prosly || r.stav === "zruseno") && <form action={prodlouzitOdkaz.bind(null, r.id)}><button className="text-xs text-blue-700 hover:underline">obnovit odkaz na 14 dní</button></form>}
                {r.stav === "cekame" && !prosly && <form action={zrusitOdkaz.bind(null, r.id)}><button className="text-xs text-slate-500 hover:text-red-700">zrušit odkaz</button></form>}
              </div>
            </section>);
        })}</div>
      )}
    </>
  );
}
