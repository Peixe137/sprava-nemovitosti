import { denPred, type SmlouvaObdobi } from "@/lib/obsazenost";
import { datum } from "@/lib/format";

export type Stitek = { klic: string; text: string; barva: string };
const BARVA = {
  zelena: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  oranzova: "bg-amber-100 text-amber-800 ring-amber-200",
  modra: "bg-blue-100 text-blue-800 ring-blue-200",
  seda: "bg-slate-100 text-slate-700 ring-slate-200",
};

/** Barevné stavy jedné nemovitosti/jednotky: pronájem ze smluv + fáze a využití. */
export function stitkyNemovitosti(n: { id: string; stav: string | null; vyuziti: string | null }, smlouvy: SmlouvaObdobi[], dnes = new Date().toISOString().slice(0, 10)): Stitek[] {
  const s: Stitek[] = [];
  const moje = smlouvy.filter((x) => x.nemovitost_id === n.id && x.stav === "aktivni");
  const bezi = moje.filter((x) => x.datum_od <= dnes && (!x.datum_do || x.datum_do >= dnes));
  const budouci = moje.filter((x) => x.datum_od > dnes).sort((a, b) => a.datum_od.localeCompare(b.datum_od));
  if (bezi.length) {
    const konci = bezi.every((x) => x.datum_do) ? bezi.map((x) => x.datum_do!).sort().at(-1)! : null;
    if (konci && !budouci.length) s.push({ klic: "konci", text: `Nájem končí ${datum(konci)}`, barva: BARVA.oranzova });
    else s.push({ klic: "pronajato", text: bezi.length > 1 ? `Pronajato (${bezi.length} smlouvy)` : "Pronajato", barva: BARVA.zelena });
  } else if (budouci.length) {
    s.push({ klic: "rezervace", text: `Rezervace do ${datum(denPred(budouci[0].datum_od))}`, barva: BARVA.oranzova });
  }
  if (n.vyuziti === "rekonstrukce") s.push({ klic: "rekonstrukce", text: "V rekonstrukci", barva: BARVA.oranzova });
  if (n.stav === "v_prodeji") s.push({ klic: "prodej", text: "K prodeji", barva: BARVA.modra });
  if (n.stav === "v_nakupu") s.push({ klic: "nakup", text: "V nákupu", barva: BARVA.oranzova });
  if (!s.some((x) => ["pronajato", "konci", "rezervace"].includes(x.klic)) && n.vyuziti === "pronajem")
    s.push({ klic: "volne", text: "Volné", barva: BARVA.seda });
  return s;
}

export function StitkyStavu({ stitky, velke }: { stitky: Stitek[]; velke?: boolean }) {
  return <>{stitky.map((x) => (
    <span key={x.klic} className={`rounded-full ring-1 ring-inset ${x.barva} ${velke ? "px-3 py-1 text-sm font-semibold" : "px-2 py-0.5 text-xs font-medium"}`}>{x.text}</span>
  ))}</>;
}
