import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { KOMODITY, SLUZBY, DRUHY_PREDPISU } from "@/lib/format";

export type Skupina = "komodita" | "sluzba" | "predpis";
const ZAKLAD: Record<Skupina, Record<string, string>> = { komodita: KOMODITY, sluzba: SLUZBY, predpis: DRUHY_PREDPISU };
export const NOVA = "__nova__";

/** Výchozí položky + vlastní doplněné uživatelem. */
export async function nactiCiselnik(supabase: SupabaseClient, skupina: Skupina): Promise<Record<string, string>> {
  const { data } = await supabase.from("ciselnik").select("kod, nazev").eq("skupina", skupina).order("nazev");
  return { ...ZAKLAD[skupina], ...Object.fromEntries((data ?? []).map((x) => [x.kod, x.nazev])) };
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 34);

/** Když uživatel zvolil „+ Nová položka“, založí ji v číselníku a vrátí její kód. */
export async function kodPolozky(supabase: SupabaseClient, skupina: Skupina, hodnota: string | null, novyNazev: string | null): Promise<string | null> {
  if (hodnota !== NOVA) return hodnota;
  const nazev = (novyNazev ?? "").trim();
  if (!nazev) return null;
  const zaklad = slug(nazev) || "polozka";
  // u plateb: „Záloha …“ = záloha k vyúčtování, jinak paušál/ostatní (do vyúčtování nevstupuje)
  const kod = skupina === "predpis" ? (zaklad.startsWith("zaloha_") ? zaklad : /^zaloha/.test(zaklad) ? `zaloha_${zaklad.slice(6).replace(/^_/, "")}` : zaklad) : zaklad;
  const existujici = Object.entries(ZAKLAD[skupina]).find(([, v]) => v.toLowerCase() === nazev.toLowerCase());
  if (existujici) return existujici[0];
  await supabase.from("ciselnik").upsert({ skupina, kod, nazev }, { onConflict: "organizace_id,skupina,kod", ignoreDuplicates: true });
  return kod;
}
