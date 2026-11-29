"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { mojeRole, navrhnoutSmazani, NAVRZENO } from "@/lib/role";

const t = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : v; };
const n = (f: FormData, k: string) => { const v = t(f, k); return v == null ? null : Number(v.replace(/\s/g, "").replace(",", ".")); };

const udaje = (f: FormData) => ({
  druh: t(f, "druh") ?? "vlastni_firma", nazev: t(f, "nazev"), zkratka: t(f, "zkratka")?.replace(/^@/, "").toUpperCase() ?? null,
  pravni_forma: t(f, "pravni_forma") ?? "PO", ico: t(f, "ico"), dic: t(f, "dic"), cislo_uctu: t(f, "cislo_uctu"), adresa: t(f, "adresa"),
  platce_dph: f.get("platce_dph") === "on", email: t(f, "email"), telefon: t(f, "telefon"), poznamka: t(f, "poznamka"),
});

const bezUctu = (f: FormData) => (t(f, "druh") ?? "vlastni_firma") === "vlastni_firma" && !t(f, "cislo_uctu");
const CHYBI_UCET = encodeURIComponent("U vlastní firmy je číslo účtu povinné.");

export async function pridatVlastnika(f: FormData) {
  if (bezUctu(f)) redirect(`/vlastnici?chyba=${CHYBI_UCET}`);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("vlastnik").insert(udaje(f));
  if (error) redirect(`/vlastnici?chyba=${encodeURIComponent(error.message)}`);
  revalidatePath("/vlastnici");
  redirect("/vlastnici");
}

export async function upravitVlastnika(id: string, f: FormData) {
  if (bezUctu(f)) redirect(`/vlastnici/${id}?chyba=${CHYBI_UCET}`);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("vlastnik").update({
    ...udaje(f), odmena_typ: t(f, "odmena_typ"), odmena_hodnota: n(f, "odmena_hodnota"), dan_rezim: t(f, "dan_rezim"),
  }).eq("id", id);
  if (error) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(`/vlastnici?zprava=${encodeURIComponent("Vlastník uložen.")}`);
}

export async function smazatVlastnika(id: string, f: FormData) {
  if (f.get("potvrzeni") !== "on") redirect(`/vlastnici/${id}`);
  const supabase = await supabaseServer();
  const [{ count: nem }, { count: sml }] = await Promise.all([
    supabase.from("vlastnictvi").select("id", { count: "exact", head: true }).eq("vlastnik_id", id),
    supabase.from("najemni_smlouva").select("id", { count: "exact", head: true }).eq("pronajimatel_id", id),
  ]);
  if (nem || sml) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent(`Nelze smazat: vlastní ${nem ?? 0} nemovitostí a pronajímá v ${sml ?? 0} smlouvách. Nejdřív u nich změňte vlastníka.`)}`);
  if (await mojeRole(supabase) !== "majitel") {
    const { data: v } = await supabase.from("vlastnik").select("nazev").eq("id", id).single();
    const e = await navrhnoutSmazani(supabase, { tabulka: "vlastnik", id, popis: `Vlastník ${v?.nazev ?? ""}`, odkaz: `/vlastnici/${id}` });
    redirect(`/vlastnici/${id}?${e ? `chyba=${encodeURIComponent(e)}` : `zprava=${encodeURIComponent(NAVRZENO)}`}`);
  }
  const { error } = await supabase.from("vlastnik").delete().eq("id", id);
  if (error) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent(error.message)}`);
  revalidatePath("/vlastnici");
  redirect("/vlastnici");
}

/** Logo vlastníka (zobrazí se ve formuláři pro nájemníky). „Výchozí“ = použije se, když vlastník nemovitosti logo nemá. */
export async function nahratLogo(id: string, f: FormData) {
  const supabase = await supabaseServer();
  const soubor = f.get("logo");
  const vychozi = f.get("logo_vychozi") === "on";
  const { data: v } = await supabase.from("vlastnik").select("organizace_id, logo_cesta").eq("id", id).single();
  if (!v) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent("Vlastník nenalezen.")}`);
  let cesta = v!.logo_cesta as string | null;
  if (soubor instanceof File && soubor.size > 0) {
    if (soubor.size > 2 * 1024 * 1024) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent("Logo může mít nejvýš 2 MB.")}`);
    if (!["image/png", "image/jpeg", "image/svg+xml", "image/webp"].includes(soubor.type))
      redirect(`/vlastnici/${id}?chyba=${encodeURIComponent("Logo nahrajte jako PNG, JPG, SVG nebo WebP.")}`);
    const pripona = soubor.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const nova = `${v!.organizace_id}/${id}/logo-${Date.now()}.${pripona}`;
    const { error } = await supabase.storage.from("loga").upload(nova, soubor, { contentType: soubor.type, upsert: true });
    if (error) redirect(`/vlastnici/${id}?chyba=${encodeURIComponent("Nahrání loga se nepodařilo: " + error.message)}`);
    if (cesta) await supabase.storage.from("loga").remove([cesta]);
    cesta = nova;
  }
  if (vychozi) await supabase.from("vlastnik").update({ logo_vychozi: false }).neq("id", id).eq("logo_vychozi", true);
  await supabase.from("vlastnik").update({ logo_cesta: cesta, logo_vychozi: vychozi }).eq("id", id);
  revalidatePath(`/vlastnici/${id}`);
  redirect(`/vlastnici/${id}#logo`);
}

export async function smazatLogo(id: string) {
  const supabase = await supabaseServer();
  const { data: v } = await supabase.from("vlastnik").select("logo_cesta").eq("id", id).single();
  if (v?.logo_cesta) await supabase.storage.from("loga").remove([v.logo_cesta]);
  await supabase.from("vlastnik").update({ logo_cesta: null, logo_vychozi: false }).eq("id", id);
  revalidatePath(`/vlastnici/${id}`);
  redirect(`/vlastnici/${id}#logo`);
}
