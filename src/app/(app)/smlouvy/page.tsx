import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { datum } from "@/lib/format";
import { Nadpis } from "@/components/Chyba";
import { stitkyNemovitosti } from "@/lib/stavNemovitosti";

export default async function Smlouvy() {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("najemni_smlouva")
    .select("id, nemovitost_id, variabilni_symbol, datum_od, datum_do, stav, den_splatnosti, nemovitost(nazev), pronajimatel:pronajimatel_id(nazev), najemni_smlouva_osoba(osoba(jmeno, prijmeni, nazev_firmy))")
    .order("datum_od", { ascending: false });
  const { data: nem } = await supabase.from("nemovitost").select("id, nadrazena_id, stav, vyuziti").is("archivovano_dne", null);
  const sObdobi = (data ?? []).map((x) => ({ nemovitost_id: (x as unknown as { nemovitost_id: string }).nemovitost_id, datum_od: x.datum_od, datum_do: x.datum_do, stav: x.stav }));
  // počítají se jednotky a samostatné nemovitosti (budova s jednotkami se nepočítá dvakrát)
  const rodice = new Set((nem ?? []).map((x) => x.nadrazena_id).filter(Boolean));
  const listy = (nem ?? []).filter((x) => !rodice.has(x.id));
  const pocty = new Map<string, number>();
  for (const x of listy) for (const st of stitkyNemovitosti(x, sObdobi)) pocty.set(st.klic, (pocty.get(st.klic) ?? 0) + 1);
  const dlazdice = [
    { k: "pronajato", t: "Pronajato", c: "dlazdice-zelena", n: (pocty.get("pronajato") ?? 0) + (pocty.get("konci") ?? 0) },
    { k: "volne", t: "Volné k pronájmu", c: "dlazdice-cervena", n: pocty.get("volne") ?? 0 },
    { k: "rezervace", t: "Rezervace", c: "dlazdice-oranzova", n: pocty.get("rezervace") ?? 0 },
    { k: "konci", t: "Nájem končí", c: "dlazdice-oranzova", n: pocty.get("konci") ?? 0 },
    { k: "rekonstrukce", t: "V rekonstrukci", c: "dlazdice-oranzova", n: pocty.get("rekonstrukce") ?? 0 },
    { k: "nakup", t: "V nákupu", c: "dlazdice-oranzova", n: pocty.get("nakup") ?? 0 },
    { k: "prodej", t: "K prodeji", c: "dlazdice-modra", n: pocty.get("prodej") ?? 0 },
  ];
  const radky = (data ?? []) as unknown as {
    id: string; variabilni_symbol: string; datum_od: string; datum_do: string | null; stav: string; den_splatnosti: number;
    nemovitost: { nazev: string }; pronajimatel: { nazev: string };
    najemni_smlouva_osoba: { osoba: { jmeno: string | null; prijmeni: string | null; nazev_firmy: string | null } }[];
  }[];

  return (
    <>
      <Nadpis titulek="Nájemní smlouvy" akce={<Link href="/smlouvy/nova" className="tlacitko">+ Nová smlouva</Link>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {dlazdice.map((d) => (
          <Link key={d.k} href="/nemovitosti" className={`${d.c} hover:brightness-[0.98]`}>
            <div className="stitek">{d.t}</div>
            <div className="text-2xl font-semibold tabular-nums">{d.n}</div>
          </Link>))}
      </div>
      <p className="-mt-4 mb-4 text-xs text-slate-500">Počítají se jednotky a samostatné nemovitosti ({listy.length}), budovy s jednotkami jen přes své jednotky.</p>
      <div className="karta overflow-x-auto">
        {radky.length === 0 ? <p className="text-sm text-slate-500">Zatím žádné smlouvy.</p> : (
          <table className="tabulka">
            <thead><tr><th>VS</th><th>Nájemník</th><th>Nemovitost</th><th>Pronajímatel</th><th>Období</th><th>Splatnost</th><th>Stav</th></tr></thead>
            <tbody>{radky.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/smlouvy/${s.id}`} className="odkaz">{s.variabilni_symbol}</Link></td>
                <td>{s.najemni_smlouva_osoba.map((o) => o.osoba?.nazev_firmy ?? `${o.osoba?.prijmeni ?? ""} ${o.osoba?.jmeno ?? ""}`).join(", ")}</td>
                <td>{s.nemovitost?.nazev}</td>
                <td>{s.pronajimatel?.nazev}</td>
                <td>{datum(s.datum_od)} – {s.datum_do ? datum(s.datum_do) : "neurčito"}</td>
                <td>{s.den_splatnosti}. v měsíci</td>
                <td>{s.stav === "aktivni" && s.datum_od > new Date().toISOString().slice(0, 10) ? <>aktivní <span className="text-xs text-blue-700">(začíná {datum(s.datum_od)})</span></> : s.stav}</td>
              </tr>))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
