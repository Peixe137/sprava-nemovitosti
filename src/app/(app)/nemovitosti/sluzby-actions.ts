"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { kodPolozky } from "@/lib/ciselnik";

const t = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : v; };
const n = (f: FormData, k: string) => { const v = t(f, k); return v == null ? null : Number(v.replace(/\s/g, "").replace(",", ".")); };
const zpet = (nemId: string, chyba?: string | null): never => {
  revalidatePath(`/nemovitosti/${nemId}`);
  redirect(`/nemovitosti/${nemId}${chyba ? `?chyba=${encodeURIComponent(chyba)}` : ""}#sluzby`);
};

async function udaje(f: FormData) {
  const supabase = await supabaseServer();
  const zpusob = t(f, "zpusob") ?? "zaloha";
  return {
    supabase,
    d: {
      sluzba: (await kodPolozky(supabase, "sluzba", t(f, "sluzba"), t(f, "sluzba_nova"))) ?? "ostatni",
      upresneni: t(f, "upresneni"), dodavatel_id: t(f, "dodavatel_id"), naklad_mesicne: n(f, "naklad_mesicne"),
      zpusob, castka_najemce: zpusob === "zaloha" || zpusob === "pausal" ? n(f, "castka_najemce") : null,
      perioda: t(f, "perioda") ?? "mesicne", meridlo_id: t(f, "meridlo_id"), odberne_misto_id: t(f, "odberne_misto_id"),
      klic: t(f, "klic") ?? (zpusob === "pausal" ? "pevny" : "spotreba"), platnost_od: t(f, "platnost_od"), poznamka: t(f, "poznamka"),
    },
  };
}

export async function pridatSluzbu(nemId: string, f: FormData) {
  const { supabase, d } = await udaje(f);
  const { error } = await supabase.from("sluzba_nemovitosti").insert({ ...d, nemovitost_id: nemId });
  zpet(nemId, error?.message);
}

export async function upravitSluzbu(nemId: string, id: string, f: FormData) {
  const { supabase, d } = await udaje(f);
  const { error } = await supabase.from("sluzba_nemovitosti").update(d).eq("id", id);
  zpet(nemId, error?.message);
}

/** Ukončí službu (zůstane v historii a u starých smluv). */
export async function ukoncitSluzbu(nemId: string, id: string) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("sluzba_nemovitosti").update({ platnost_do: new Date().toISOString().slice(0, 10) }).eq("id", id);
  zpet(nemId, error?.message);
}

export async function smazatSluzbu(nemId: string, id: string) {
  const supabase = await supabaseServer();
  const { count } = await supabase.from("predpis_polozka").select("id", { count: "exact", head: true }).eq("sluzba_id", id);
  if (count) zpet(nemId, "Službu používá nájemní smlouva – místo smazání ji ukončete.");
  const { error } = await supabase.from("sluzba_nemovitosti").delete().eq("id", id);
  zpet(nemId, error?.message);
}
