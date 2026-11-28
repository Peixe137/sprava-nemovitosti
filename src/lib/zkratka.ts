// Návrh firemní zkratky ze jména: 3 velká písmena (bez @ – zavináč se přidává při zobrazení).
// Jedno slovo → první 3 znaky; dvě slova → první 2 znaky prvního + první znak druhého slova;
// tři a více slov → první písmeno každého z prvních tří slov (PP REAL CZ → PRC). Petr Novák osobně = NPJ.
// Právní formy (s.r.o., a.s., spol. …) a diakritika se ignorují.
const FORMY = /\b(s\.?\s?r\.?\s?o\.?|spol\.?|a\.?\s?s\.?|v\.?\s?o\.?\s?s\.?|k\.?\s?s\.?|z\.?\s?s\.?|z\.?\s?ú\.?|o\.?\s?p\.?\s?s\.?|se|s\.?\s?p\.?)(?=\s|$|,)/gi;

export function navrhZkratky(nazev: string): string {
  const slova = nazev
    .normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(FORMY, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/).filter(Boolean);
  if (!slova.length) return "";
  const male = slova.map((x) => x.toLowerCase()).sort().join(" ");
  if (male === "novak petr") return "NPJ";
  const z = slova.length === 1 ? slova[0].slice(0, 3)
    : slova.length === 2 ? slova[0].slice(0, 2) + slova[1].slice(0, 1)
    : slova.slice(0, 3).map((x) => x[0]).join("");
  return z.toUpperCase();
}
