import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Chyba, Nadpis } from "@/components/Chyba";
import { Zprava } from "@/components/Zprava";
import { Odeslat } from "@/components/Odeslat";
import { HledatNemovitost } from "@/components/HledatNemovitost";
import { moznostiNemovitosti } from "@/lib/vyberNemovitosti";
import { DRUHY_TERMINU, PRIORITY, OPAKOVANI, datum } from "@/lib/format";
import { Prilohy, nactiPrilohy, organizace } from "@/components/Prilohy";
import { clenove, jmenoClena, type Clen } from "@/components/PoleSpravce";
import { pridatTermin, upravitTermin, splnitTermin, znovuOtevrit, smazatTermin } from "./actions";

type T = { zodpovedny_id: string | null; id: string; druh: string; nazev: string; datum: string; priorita: string; popis: string | null; opakovani: string; upozornit_dni: number;
  splneno: boolean; splneno_dne: string | null; nemovitost_id: string | null; nemovitost: { nazev: string } | null };

function Formular({ akce, v, moznosti, tlacitko, lide }: { akce: (f: FormData) => Promise<void>; v?: T; moznosti: Awaited<ReturnType<typeof moznostiNemovitosti>>; tlacitko: string; lide: Clen[] }) {
  return (
    <form action={akce} className="grid gap-3 text-sm sm:grid-cols-4">
      <label className="block sm:col-span-2"><span className="stitek">Co</span><input name="nazev" required defaultValue={v?.nazev} placeholder="Revize plynu, výměna zámku, pojistka…" className="pole" /></label>
      <label className="block"><span className="stitek">Druh</span>
        <select name="druh" defaultValue={v?.druh ?? "ukol"} className="pole">{Object.entries(DRUHY_TERMINU).filter(([k]) => k !== "konec_smlouvy").map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
      <label className="block"><span className="stitek">Důležitost</span>
        <select name="priorita" defaultValue={v?.priorita ?? "dulezite"} className="pole">{Object.entries(PRIORITY).map(([k, x]) => <option key={k} value={k}>{x.text}</option>)}</select></label>
      <label className="block"><span className="stitek">Termín</span><input type="date" name="datum" required defaultValue={v?.datum ?? new Date().toISOString().slice(0, 10)} className="pole" /></label>
      <label className="block"><span className="stitek">Opakování</span>
        <select name="opakovani" defaultValue={v?.opakovani ?? "zadne"} className="pole">{Object.entries(OPAKOVANI).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
      <label className="block"><span className="stitek">Upozornit dní předem</span><input type="number" name="upozornit_dni" min={0} max={365} defaultValue={v?.upozornit_dni ?? 14} className="pole" /></label>
      <label className="block"><span className="stitek">Nemovitost</span><HledatNemovitost name="nemovitost" moznosti={moznosti} vychozi={v?.nemovitost_id ?? ""} prazdna="Bez nemovitosti" /></label>
      <label className="block"><span className="stitek">Zodpovídá</span>
        <select name="zodpovedny_id" defaultValue={v?.zodpovedny_id ?? ""} className="pole">
          <option value="">Správce nemovitosti / administrátor</option>
          {lide.map((c) => <option key={c.user_id} value={c.user_id}>{jmenoClena(c)}</option>)}
        </select></label>
      <label className="block sm:col-span-3"><span className="stitek">Poznámka</span><textarea name="popis" rows={2} defaultValue={v?.popis ?? ""} className="pole" /></label>
      <div className="flex items-end"><Odeslat className="w-full justify-center">{tlacitko}</Odeslat></div>
    </form>
  );
}

/** Úkoly, termíny a revize – barva podle důležitosti (urgentní červeně, důležité zeleně, nedůležité šedě). */
export default async function Terminy({ searchParams }: PageProps<"/terminy">) {
  const sp = await searchParams;
  const zobrazit = sp.zobrazit === "splnene" ? "splnene" : "otevrene";
  const priorita = typeof sp.priorita === "string" ? sp.priorita : "";
  const nem = typeof sp.nemovitost === "string" ? sp.nemovitost : "";
  const uprav = typeof sp.uprav === "string" ? sp.uprav : "";
  const kdo = typeof sp.kdo === "string" ? sp.kdo : "";
  const supabase = await supabaseServer();
  let q = supabase.from("termin").select("id, druh, nazev, datum, priorita, popis, opakovani, upozornit_dni, splneno, splneno_dne, nemovitost_id, zodpovedny_id, nemovitost(nazev)")
    .eq("splneno", zobrazit === "splnene").order(zobrazit === "splnene" ? "splneno_dne" : "datum", { ascending: zobrazit !== "splnene" }).limit(300);
  if (priorita) q = q.eq("priorita", priorita);
  const [{ data }, moznosti, podrizene, lide] = await Promise.all([
    q, moznostiNemovitosti(supabase, { vcetneArchivu: false }),
    nem ? supabase.from("nemovitost").select("id").eq("nadrazena_id", nem) : Promise.resolve({ data: [] as { id: string }[] }),
    clenove(),
  ]);
  const ids = new Set([nem, ...(podrizene.data ?? []).map((x) => x.id)]);
  // kdo koho vidí: administrátor všechny, správce sebe a údržbáře, ostatní jen sebe
  const { data: { user } } = await supabase.auth.getUser();
  const ja = lide.find((c) => c.user_id === user?.id);
  const mojeRoleTeam = ja?.role ?? "host";
  const viditelni = mojeRoleTeam === "majitel" ? lide
    : mojeRoleTeam === "spravce" ? lide.filter((c) => c.user_id === ja?.user_id || c.role === "udrzbar")
    : lide.filter((c) => c.user_id === ja?.user_id);
  const viditelniIds = new Set(viditelni.map((c) => c.user_id));
  const kdoId = kdo === "ja" ? ja?.user_id ?? "" : kdo;
  const PORADI: Record<string, number> = { urgentni: 0, dulezite: 1, nedulezite: 2 };
  const dnes = new Date().toISOString().slice(0, 10);
  const radky = ((data ?? []) as unknown as T[]).filter((r) => !nem || (r.nemovitost_id && ids.has(r.nemovitost_id)))
    .filter((r) => mojeRoleTeam === "majitel" || !r.zodpovedny_id || viditelniIds.has(r.zodpovedny_id))
    .filter((r) => !kdoId || r.zodpovedny_id === kdoId)
    .sort((a, b) => zobrazit === "splnene" ? 0 : (Number(b.datum < dnes) - Number(a.datum < dnes)) || (PORADI[a.priorita] - PORADI[b.priorita]) || a.datum.localeCompare(b.datum));
  const [prilohy, org] = await Promise.all([nactiPrilohy("termin", radky.map((r) => r.id)), organizace()]);
  const cestaZpet = "/terminy";
  const pocet = (p: string) => radky.filter((r) => r.priorita === p).length;
  const odkaz = (zmena: Record<string, string>) => `/terminy?${new URLSearchParams(Object.entries({ zobrazit, priorita, nemovitost: nem, kdo, ...zmena }).filter(([, v]) => v && v !== "otevrene"))}`;

  return (
    <>
      <Nadpis titulek="Úkoly a termíny" podtitulek="Revize, pojištění, daně a běžné úkoly k nemovitostem" />
      <Chyba text={typeof sp.chyba === "string" ? sp.chyba : undefined} />
      <Zprava />
      <details className="karta mb-6" open={radky.length === 0 && zobrazit === "otevrene"}>
        <summary className="cursor-pointer font-medium">+ Nový úkol nebo termín</summary>
        <div className="mt-3"><Formular akce={pridatTermin} moznosti={moznosti} tlacitko="Přidat" lide={viditelni} /></div>
      </details>

      <div className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
        {[["otevrene", "Otevřené"], ["splnene", "Splněné"]].map(([k, x]) => (
          <Link key={k} href={odkaz({ zobrazit: k })} className={`rounded-full px-3 py-1 ${zobrazit === k ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{x}</Link>))}
        <span className="mx-2 text-slate-300">|</span>
        <Link href={odkaz({ priorita: "" })} className={`rounded-full px-3 py-1 ${!priorita ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>Vše</Link>
        {Object.entries(PRIORITY).map(([k, x]) => (
          <Link key={k} href={odkaz({ priorita: k })} className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${priorita === k ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
            <i className={`inline-block h-2 w-2 rounded-full ${x.tecka}`} />{x.text}{!priorita && pocet(k) ? ` (${pocet(k)})` : ""}</Link>))}
        <div className="ml-auto w-64"><HledatNemovitost name="nemovitost" moznosti={moznosti} vychozi={nem} prazdna="Všechny nemovitosti"
          navigace={`/terminy?${new URLSearchParams(Object.entries({ zobrazit, priorita, kdo }).filter(([, v]) => v && v !== "otevrene"))}&nemovitost=`} /></div>
      </div>
      {viditelni.length > 1 && (
        <div className="-mt-2 mb-4 flex flex-wrap items-center gap-1.5 text-sm">
          <span className="stitek mr-1">Zodpovídá</span>
          {[["", "Všichni"], ["ja", "Moje úkoly"], ...viditelni.filter((c) => c.user_id !== ja?.user_id).map((c) => [c.user_id, jmenoClena(c)])].map(([k, x]) => (
            <Link key={k || "vse"} href={odkaz({ kdo: k })} className={`rounded-full px-3 py-1 ${kdo === k ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{x}</Link>))}
        </div>)}

      <section className="karta">
        {radky.length === 0 ? <p className="text-sm text-slate-500">{zobrazit === "splnene" ? "Zatím nic splněno." : "Žádné otevřené úkoly ani termíny."}</p> : (
          <ul className="space-y-2">{radky.map((r) => {
            const p = PRIORITY[r.priorita] ?? PRIORITY.dulezite;
            const pozde = !r.splneno && r.datum < dnes;
            return (
              <li key={r.id} id={`u-${r.id}`} className={`rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm ${p.radek} ${r.splneno ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-3">
                    <form action={(r.splneno ? znovuOtevrit : splnitTermin).bind(null, r.id)} className="pt-0.5">
                      <button title={r.splneno ? "Splněno – kliknutím vrátit" : "Označit jako splněné"} aria-label={r.splneno ? "Vrátit mezi otevřené" : "Označit jako splněné"}
                        className={`flex h-5 w-5 items-center justify-center rounded-md border text-xs leading-none transition ${r.splneno
                          ? "border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600"
                          : "border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500"}`}>✓</button>
                    </form>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${p.stitek}`}>{p.text}</span>
                      <Link href={uprav === r.id ? odkaz({}) : `${odkaz({ uprav: r.id })}#u-${r.id}`} className={`font-semibold hover:text-blue-700 hover:underline ${r.splneno ? "line-through" : ""}`}>{r.nazev}</Link>
                      <span className="text-xs text-slate-500">{DRUHY_TERMINU[r.druh] ?? r.druh}{r.opakovani !== "zadne" ? ` · ${OPAKOVANI[r.opakovani].toLowerCase()}` : ""}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs">
                      {r.nemovitost && <Link href={`/nemovitosti/${r.nemovitost_id}`} className="odkaz">{r.nemovitost.nazev}</Link>}
                      {r.zodpovedny_id && <span className="text-slate-500">zodpovídá: {jmenoClena(lide.find((c) => c.user_id === r.zodpovedny_id))}</span>}
                    </div>
                    {r.popis && <div className="mt-1 whitespace-pre-line text-xs text-slate-600">{r.popis}</div>}
                    {(prilohy.get(r.id)?.length ?? 0) > 0 && uprav !== r.id && <div className="mt-2"><Prilohy seznam={prilohy.get(r.id)!} org={org} tabulka="termin" zaznamId={r.id} cesta={cestaZpet} nahravat={false} /></div>}
                  </div>
                  </div>
                  <div className="flex items-center gap-3 whitespace-nowrap">
                    <span className={pozde ? "font-semibold text-red-700" : "text-slate-600"}>{r.splneno ? `splněno ${datum(r.splneno_dne)}` : `${pozde ? "po termínu · " : ""}${datum(r.datum)}`}</span>
                    <Link href={odkaz({ uprav: r.id })} className="text-xs text-blue-700 hover:underline">{(prilohy.get(r.id)?.length ?? 0) ? `📎 ${prilohy.get(r.id)!.length} · ` : ""}upravit / přílohy</Link>
                  </div>
                </div>
                {uprav === r.id && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <Formular akce={upravitTermin.bind(null, r.id)} v={r} moznosti={moznosti} tlacitko="Uložit" lide={viditelni} />
                    <div className="mt-3"><div className="stitek mb-1">Fotky a dokumenty</div>
                      <Prilohy seznam={prilohy.get(r.id) ?? []} org={org} tabulka="termin" zaznamId={r.id} cesta={cestaZpet} /></div>
                    <form action={smazatTermin.bind(null, r.id)} className="mt-2 text-right"><button className="text-xs text-slate-400 hover:text-red-700">smazat</button></form>
                  </div>)}
              </li>);
          })}</ul>
        )}
      </section>
    </>
  );
}
