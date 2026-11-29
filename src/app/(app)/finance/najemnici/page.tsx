import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Nadpis } from "@/components/Chyba";
import { Castka } from "@/components/Castka";
import { datum } from "@/lib/format";

type P = { druh: string; castka: number; perioda: string; platnost_od: string; platnost_do: string | null };
type H = { druh: string; castka: number; uhrazeno: number; stav: string; splatnost: string; pohledavka_polozka: { druh: string; castka: number }[] };
type S = {
  id: string; variabilni_symbol: string; datum_od: string; datum_do: string | null; stav: string; nemovitost: { id: string; nazev: string } | null;
  najemni_smlouva_osoba: { role: string; osoba: { id: string; jmeno: string | null; prijmeni: string | null; nazev_firmy: string | null } | null }[];
  predpis_polozka: P[]; pohledavka: H[];
};
const NA_MESIC: Record<string, number> = { mesicne: 1, ctvrtletne: 3, pololetne: 6, rocne: 12 };
const zaloha = (druh: string) => druh.startsWith("zaloha_");

/** Finanční přehled nájemníků: měsíční předpis (nájem a paušály / zálohy), zaplaceno celkem a dluh. */
export default async function FinanceNajemnici({ searchParams }: PageProps<"/finance/najemnici">) {
  const sp = await searchParams;
  const vse = sp.stav === "vse";
  const supabase = await supabaseServer();
  const dnes = new Date().toISOString().slice(0, 10);
  let q = supabase.from("najemni_smlouva")
    .select("id, variabilni_symbol, datum_od, datum_do, stav, nemovitost(id, nazev), najemni_smlouva_osoba(role, osoba(id, jmeno, prijmeni, nazev_firmy)), predpis_polozka(druh, castka, perioda, platnost_od, platnost_do), pohledavka(druh, castka, uhrazeno, stav, splatnost, pohledavka_polozka(druh, castka))")
    .order("datum_od", { ascending: false });
  if (!vse) q = q.eq("stav", "aktivni");
  const { data } = await q;
  const radky = ((data ?? []) as unknown as S[])
    .filter((s) => vse || !s.datum_do || s.datum_do >= dnes)
    .map((s) => {
      const platne = s.predpis_polozka.filter((p) => !p.platnost_do || p.platnost_do >= dnes);
      const mesNajem = platne.filter((p) => !zaloha(p.druh)).reduce((a, p) => a + Number(p.castka) / (NA_MESIC[p.perioda] ?? 1), 0);
      const mesZalohy = platne.filter((p) => zaloha(p.druh)).reduce((a, p) => a + Number(p.castka) / (NA_MESIC[p.perioda] ?? 1), 0);
      const periody = [...new Set(platne.map((p) => p.perioda))];
      let zaplacenoNajem = 0, zaplacenoZalohy = 0, dluh = 0;
      for (const h of s.pohledavka) {
        if (h.druh === "kauce") continue;
        const podil = Number(h.castka) ? Math.min(1, Number(h.uhrazeno) / Number(h.castka)) : 0;
        const zal = (h.pohledavka_polozka ?? []).filter((x) => zaloha(x.druh)).reduce((a, x) => a + Number(x.castka), 0);
        zaplacenoZalohy += zal * podil;
        zaplacenoNajem += Number(h.uhrazeno) - zal * podil;
        if (["otevrena", "castecne"].includes(h.stav) && h.splatnost < dnes) dluh += Number(h.castka) - Number(h.uhrazeno);
      }
      const o = s.najemni_smlouva_osoba.find((x) => x.role === "najemce")?.osoba;
      return { ...s, mesNajem, mesZalohy, periody, zaplacenoNajem, zaplacenoZalohy, dluh, najemce: o, jmeno: o?.nazev_firmy ?? [o?.prijmeni, o?.jmeno].filter(Boolean).join(" ") };
    })
    .sort((a, b) => b.dluh - a.dluh || a.jmeno.localeCompare(b.jmeno, "cs"));
  const soucet = (k: "mesNajem" | "mesZalohy" | "zaplacenoNajem" | "zaplacenoZalohy" | "dluh") => radky.reduce((a, r) => a + r[k], 0);
  const PERIODA: Record<string, string> = { mesicne: "měsíčně", ctvrtletne: "čtvrtletně", pololetne: "pololetně", rocne: "ročně" };

  return (
    <>
      <Nadpis titulek="Nájemníci – finance" podtitulek="Předpis přepočtený na měsíc (čtvrtletní a roční platby ÷ 3 / 12), zaplaceno celkem od začátku nájmu a dluh po splatnosti. Zálohy na služby jsou zvlášť – jsou to cizí peníze." />
      <div className="mb-4 flex gap-1.5 text-sm">
        <Link href="/finance/najemnici" className={`rounded-full px-3 py-1 ${!vse ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>Aktivní nájmy</Link>
        <Link href="/finance/najemnici?stav=vse" className={`rounded-full px-3 py-1 ${vse ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>Včetně ukončených</Link>
      </div>
      <div className="karta overflow-x-auto">
        {radky.length === 0 ? <p className="text-sm text-slate-500">Žádné nájemní smlouvy.</p> : (
          <table className="tabulka text-sm">
            <thead><tr>
              <th>Nájemník</th><th>Nemovitost / smlouva</th>
              <th className="text-right">Nájem a paušály<div className="font-normal normal-case">měsíčně</div></th>
              <th className="text-right text-blue-800">Zálohy na služby<div className="font-normal normal-case">měsíčně</div></th>
              <th className="text-right">Zaplacený nájem<div className="font-normal normal-case">celkem</div></th>
              <th className="text-right text-blue-800">Zaplacené zálohy<div className="font-normal normal-case">celkem</div></th>
              <th className="text-right">Dluh</th>
            </tr></thead>
            <tbody>{radky.map((r) => (
              <tr key={r.id}>
                <td>{r.najemce ? <Link href={`/osoby/${r.najemce.id}`} className="odkaz">{r.jmeno || "–"}</Link> : "–"}</td>
                <td>{r.nemovitost ? <Link href={`/nemovitosti/${r.nemovitost.id}`} className="hover:underline">{r.nemovitost.nazev}</Link> : "–"}
                  <div className="text-xs text-slate-500"><Link href={`/smlouvy/${r.id}`} className="odkaz">VS {r.variabilni_symbol}</Link> · od {datum(r.datum_od)}{r.datum_do ? ` do ${datum(r.datum_do)}` : ""}
                    {r.periody.some((p) => p !== "mesicne") && ` · platí ${r.periody.map((p) => PERIODA[p]).join(" / ")}`}</div></td>
                <td className="text-right tabular-nums"><Castka v={r.mesNajem} /></td>
                <td className="text-right tabular-nums text-blue-800">{r.mesZalohy ? <Castka v={r.mesZalohy} /> : "–"}</td>
                <td className="text-right tabular-nums"><Castka v={r.zaplacenoNajem} /></td>
                <td className="text-right tabular-nums text-blue-800">{r.zaplacenoZalohy ? <Castka v={r.zaplacenoZalohy} /> : "–"}</td>
                <td className={`text-right font-medium tabular-nums ${r.dluh > 0 ? "minus" : "plus"}`}>{r.dluh > 0 ? <Link href={`/smlouvy/${r.id}#platby`} className="hover:underline"><Castka v={r.dluh} /></Link> : "0,00 Kč"}</td>
              </tr>))}</tbody>
            <tfoot><tr className="border-t-2 border-slate-300 font-semibold">
              <td colSpan={2}>Celkem ({radky.length})</td>
              <td className="text-right"><Castka v={soucet("mesNajem")} /></td>
              <td className="text-right text-blue-800"><Castka v={soucet("mesZalohy")} /></td>
              <td className="text-right"><Castka v={soucet("zaplacenoNajem")} /></td>
              <td className="text-right text-blue-800"><Castka v={soucet("zaplacenoZalohy")} /></td>
              <td className="text-right minus"><Castka v={soucet("dluh")} /></td>
            </tr></tfoot>
          </table>)}
      </div>
    </>
  );
}
