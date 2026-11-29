"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { nacistZAres, type AresVysledek } from "@/lib/ares";
import { hledatAdresu, type NalezenaAdresa } from "@/lib/ruian";

// Veřejné akce formuláře pro nájemníka – fungují jen s platným odkazem (tokenem).
async function platny(token: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("formular_nacist", { p_token: token });
  return (data as { stav?: string } | null)?.stav === "cekame";
}

export async function aresFormular(token: string, ico: string): Promise<{ ok: true; data: AresVysledek } | { ok: false; chyba: string }> {
  if (!(await platny(token))) return { ok: false, chyba: "Odkaz už neplatí." };
  try { return { ok: true, data: await nacistZAres(ico) }; }
  catch (e) { return { ok: false, chyba: e instanceof Error ? e.message : "Chyba při načítání z ARES." }; }
}

export async function ruianFormular(token: string, text: string): Promise<NalezenaAdresa[]> {
  if (!(await platny(token))) return [];
  try { return await hledatAdresu(text); } catch { return []; }
}

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim().slice(0, 300);

export async function odeslatFormular(token: string, f: FormData): Promise<{ ok: boolean; chyba?: string }> {
  if (f.get("souhlas") !== "on") return { ok: false, chyba: "Pro odeslání je potřeba souhlas se zpracováním osobních údajů." };
  const firma = f.get("typ") === "PO";
  if (firma ? !t(f, "nazev_firmy") : !t(f, "prijmeni")) return { ok: false, chyba: firma ? "Vyplňte název firmy." : "Vyplňte jméno a příjmení." };
  if (!t(f, "email") && !t(f, "telefon")) return { ok: false, chyba: "Vyplňte e-mail nebo telefon." };
  const ucet = t(f, "cislo_uctu");
  if (ucet && !/^((\d{1,6}-)?\d{2,10}\/\d{4}|[A-Za-z]{2}\d{2}[A-Za-z0-9 ]{10,32})$/.test(ucet)) return { ok: false, chyba: "Číslo účtu zadejte ve tvaru 123456789/0800 (případně s předčíslím 19-123456789/0800) nebo jako IBAN." };
  const seznam = (pref: string, pole: string[]) => {
    const prvni = f.getAll(`${pref}_${pole[0]}`).map(String);
    return prvni.map((_, i) => Object.fromEntries(pole.map((p) => [p, String(f.getAll(`${pref}_${p}`)[i] ?? "").trim().slice(0, 200)])))
      .filter((x) => Object.values(x).some(Boolean)).slice(0, 5);
  };
  const data = {
    typ: firma ? "PO" : "FO",
    jmeno: t(f, "jmeno"), prijmeni: t(f, "prijmeni"), datum_narozeni: t(f, "datum_narozeni"),
    nazev_firmy: firma ? t(f, "nazev_firmy") : "", ico: firma ? t(f, "ico") : "", dic: firma ? t(f, "dic") : "",
    adresa: t(f, "adresa"), email: t(f, "email"), telefon: t(f, "telefon"), cislo_uctu: ucet,
    preferovany_kanal: t(f, "preferovany_kanal") || "email",
    spolunajemnici: seznam("sn", ["jmeno", "prijmeni", "datum_narozeni", "email", "telefon"]),
    kontakty: firma ? seznam("ko", ["jmeno", "prijmeni", "funkce", "email", "telefon"]) : [],
    poznamka: t(f, "poznamka"),
    souhlas: new Date().toISOString(),
  };
  const supabase = await supabaseServer();
  const { data: v, error } = await supabase.rpc("formular_odeslat", { p_token: token, p_data: data });
  if (error) return { ok: false, chyba: "Odeslání se nepodařilo, zkuste to prosím znovu." };
  if (v !== "ok") return { ok: false, chyba: "Odkaz už neplatí nebo byl formulář odeslán. Kontaktujte prosím správce." };
  return { ok: true };
}
