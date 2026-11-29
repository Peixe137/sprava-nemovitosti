"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

const CESTA = "/najemnici/formulare";
const t = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : v; };
const chyba = (m: string): never => redirect(`${CESTA}?chyba=${encodeURIComponent(m)}`);

export async function vytvoritOdkaz(f: FormData) {
  const supabase = await supabaseServer();
  const dni = Math.min(60, Math.max(1, Number(t(f, "dni") ?? 14)));
  const platny = new Date(); platny.setDate(platny.getDate() + dni);
  const { data, error } = await supabase.from("formular_najemnika")
    .insert({ nemovitost_id: t(f, "nemovitost_id"), poznamka: t(f, "poznamka"), platny_do: platny.toISOString().slice(0, 10) })
    .select("id").single();
  if (error) chyba(error.message);
  revalidatePath(CESTA);
  redirect(`${CESTA}?novy=${data!.id}#f-${data!.id}`);
}

export async function zrusitOdkaz(id: string) {
  const supabase = await supabaseServer();
  await supabase.from("formular_najemnika").update({ stav: "zruseno" }).eq("id", id);
  revalidatePath(CESTA);
  redirect(CESTA);
}

export async function prodlouzitOdkaz(id: string) {
  const supabase = await supabaseServer();
  const d = new Date(); d.setDate(d.getDate() + 14);
  await supabase.from("formular_najemnika").update({ platny_do: d.toISOString().slice(0, 10), stav: "cekame" }).eq("id", id).in("stav", ["cekame", "zruseno"]);
  revalidatePath(CESTA);
  redirect(`${CESTA}#f-${id}`);
}

type Osoba = { jmeno?: string; prijmeni?: string; funkce?: string; email?: string; telefon?: string; datum_narozeni?: string };
type Data = Osoba & { typ: string; nazev_firmy?: string; ico?: string; dic?: string; adresa?: string; cislo_uctu?: string; preferovany_kanal?: string;
  poznamka?: string; spolunajemnici?: Osoba[]; kontakty?: Osoba[]; souhlas?: string };
const n = (s?: string) => (s && s.trim() ? s.trim() : null);

/** Z vyplněného formuláře založí nájemníka (a spolunájemníky / kontaktní osoby) v Adresáři a otevře novou smlouvu. */
export async function zpracovatFormular(id: string) {
  const supabase = await supabaseServer();
  const { data: z } = await supabase.from("formular_najemnika").select("id, nemovitost_id, data, stav, osoba_id").eq("id", id).maybeSingle();
  if (!z || !z.data) chyba("Formulář nebyl nalezen nebo ještě není vyplněný.");
  const d = z!.data as Data;
  let osobaId = z!.osoba_id as string | null;
  const spolu: string[] = [];
  if (!osobaId) {
    // když už nájemník v Adresáři je (stejné IČO nebo e-mail), jen doplníme chybějící údaje
    const hledat = d.typ === "PO" && n(d.ico) ? supabase.from("osoba").select("id").eq("ico", d.ico!.trim()).limit(1)
      : n(d.email) ? supabase.from("osoba").select("id").ilike("email", d.email!.trim()).limit(1) : null;
    const nalezena = hledat ? (await hledat).data?.[0]?.id : null;
    const udaje = {
      druh: d.typ === "PO" ? "PO" : "FO", jmeno: n(d.jmeno), prijmeni: n(d.prijmeni), nazev_firmy: n(d.nazev_firmy), ico: n(d.ico), dic: n(d.dic),
      datum_narozeni: n(d.datum_narozeni), adresa: n(d.adresa), email: n(d.email), telefon: n(d.telefon), cislo_uctu: n(d.cislo_uctu),
      preferovany_kanal: d.preferovany_kanal ?? "email",
      poznamka: [n(d.poznamka), d.souhlas && `Souhlas GDPR udělen ve formuláři ${new Date(d.souhlas).toLocaleDateString("cs-CZ")}`].filter(Boolean).join("\n") || null,
    };
    if (nalezena) {
      const { data: puvodni } = await supabase.from("osoba").select("*").eq("id", nalezena).single();
      const doplnit = Object.fromEntries(Object.entries(udaje).filter(([k, v]) => v != null && (puvodni as Record<string, unknown>)[k] == null));
      if (Object.keys(doplnit).length) await supabase.from("osoba").update(doplnit).eq("id", nalezena);
      osobaId = nalezena;
    } else {
      const { data: nova, error } = await supabase.from("osoba").insert(udaje).select("id").single();
      if (error) chyba("Nájemníka se nepodařilo založit: " + error.message);
      osobaId = nova!.id;
    }
    for (const k of d.kontakty ?? []) {
      if (!n(k.prijmeni) && !n(k.jmeno)) continue;
      await supabase.from("osoba").insert({ druh: "FO", firma_id: osobaId, jmeno: n(k.jmeno), prijmeni: n(k.prijmeni), funkce: n(k.funkce), email: n(k.email), telefon: n(k.telefon) });
    }
    for (const s of d.spolunajemnici ?? []) {
      if (!n(s.prijmeni)) continue;
      const { data: o } = await supabase.from("osoba").insert({ druh: "FO", jmeno: n(s.jmeno), prijmeni: n(s.prijmeni), datum_narozeni: n(s.datum_narozeni),
        email: n(s.email), telefon: n(s.telefon) }).select("id").single();
      if (o) spolu.push(o.id);
    }
    await supabase.from("formular_najemnika").update({ stav: "zpracovano", osoba_id: osobaId }).eq("id", id);
  }
  revalidatePath(CESTA);
  const p = new URLSearchParams({ osoba: osobaId! });
  if (z!.nemovitost_id) p.set("nemovitost", z!.nemovitost_id);
  if (spolu.length) p.set("spolu", spolu.join(","));
  redirect(`/smlouvy/nova?${p}`);
}
