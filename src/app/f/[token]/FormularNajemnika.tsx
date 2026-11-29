"use client";
import { useRef, useState, useTransition } from "react";
import { AresTlacitko } from "@/components/AresTlacitko";
import { AdresaPole } from "@/components/AdresaPole";
import { odeslatFormular } from "../actions";

const UCET = "(\\d{1,6}-)?\\d{2,10}/\\d{4}|[A-Za-z]{2}\\d{2}[A-Za-z0-9 ]{10,32}";

function Pole({ name, label, type = "text", povinne, placeholder, ...rest }: { name: string; label: string; type?: string; povinne?: boolean; placeholder?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block"><span className="stitek">{label}{povinne && <span className="text-red-600"> *</span>}</span>
      <input name={name} type={type} required={povinne} placeholder={placeholder} className="pole" {...rest} /></label>
  );
}

/** Formulář, který vyplní nový nájemník – údaje se uloží ke kontrole správci. */
export function FormularNajemnika({ token, nemovitost, adresa, platnyDo }: { token: string; nemovitost: string; adresa: string; platnyDo: string }) {
  const [typ, setTyp] = useState<"FO" | "PO">("FO");
  const [spolu, setSpolu] = useState(0);
  const [kontakty, setKontakty] = useState(1);
  const [stav, setStav] = useState<{ ok?: boolean; chyba?: string }>({});
  const [odesila, start] = useTransition();
  const chybaRef = useRef<HTMLDivElement>(null);

  if (stav.ok) return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">✓</div>
      <h1 className="text-xl font-semibold">Děkujeme, údaje jsme přijali</h1>
      <p className="mt-2 text-sm text-slate-600">Správce je zkontroluje a připraví nájemní smlouvu. Formulář můžete zavřít.</p>
    </div>
  );

  const odeslat = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => {
      const r = await odeslatFormular(token, data);
      setStav(r);
      if (!r.ok) setTimeout(() => chybaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    });
  };
  const platnost = platnyDo ? new Date(platnyDo).toLocaleDateString("cs-CZ") : "";

  return (
    <form onSubmit={odeslat} className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Údaje nájemníka</h1>
        <p className="mt-1 text-sm text-slate-600">
          Pro přípravu nájemní smlouvy{nemovitost ? <> k nemovitosti <b>{nemovitost}</b>{adresa ? ` (${adresa})` : ""}</> : ""} prosíme o vyplnění údajů.
          Vyplnění zabere asi 3 minuty.{platnost && ` Odkaz platí do ${platnost}.`}
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">
          {([["FO", "Fyzická osoba"], ["PO", "Firma / podnikatel"]] as const).map(([k, x]) => (
            <button key={k} type="button" onClick={() => setTyp(k)}
              className={`flex-1 rounded-lg px-3 py-2 font-medium transition ${typ === k ? "bg-white shadow-sm" : "text-slate-600"}`}>{x}</button>))}
        </div>
        <input type="hidden" name="typ" value={typ} />
        {typ === "PO" && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Pole name="ico" label="IČO" inputMode="numeric" povinne />
            <div className="self-end"><AresTlacitko token={token} mapovani={{ nazev: "nazev_firmy", adresa: "adresa", dic: "dic" }} /></div>
            <Pole name="dic" label="DIČ" placeholder="CZ…" />
            <div className="sm:col-span-3"><Pole name="nazev_firmy" label="Název firmy" povinne /></div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole name="jmeno" label={typ === "PO" ? "Jméno jednatele" : "Jméno"} povinne={typ === "FO"} autoComplete="given-name" />
          <Pole name="prijmeni" label={typ === "PO" ? "Příjmení jednatele" : "Příjmení"} povinne={typ === "FO"} autoComplete="family-name" />
          <Pole name="datum_narozeni" label="Datum narození" type="date" povinne={typ === "FO"} />
        </div>
        <AdresaPole token={token} label={typ === "PO" ? "Sídlo" : "Adresa trvalého bydliště"} povinne />
        <div className="grid gap-3 sm:grid-cols-2">
          <Pole name="email" label="E-mail" type="email" autoComplete="email" povinne />
          <Pole name="telefon" label="Telefon" type="tel" autoComplete="tel" placeholder="+420…" povinne />
          <Pole name="cislo_uctu" label="Číslo účtu (pro vrácení kauce, přeplatků)" placeholder="123456789/0800" pattern={UCET}
            title="Ve tvaru 123456789/0800, s předčíslím 19-123456789/0800, nebo IBAN" />
          <label className="block"><span className="stitek">Jak vás máme kontaktovat</span>
            <select name="preferovany_kanal" className="pole" defaultValue="email">
              <option value="email">E-mail</option><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option>
            </select></label>
        </div>
      </section>

      {typ === "PO" && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold">Kontaktní osoby</h2>
          <p className="text-xs text-slate-500">Kdo bude s námi řešit nájem (provoz, faktury…).</p>
          {Array.from({ length: kontakty }).map((_, i) => (
            <div key={i} className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-5">
              <input name="ko_jmeno" placeholder="Jméno" className="pole" /><input name="ko_prijmeni" placeholder="Příjmení" className="pole" />
              <input name="ko_funkce" placeholder="Funkce" className="pole" /><input name="ko_email" type="email" placeholder="E-mail" className="pole" />
              <input name="ko_telefon" type="tel" placeholder="Telefon" className="pole" />
            </div>))}
          {kontakty < 5 && <button type="button" onClick={() => setKontakty((x) => x + 1)} className="text-sm text-blue-700 hover:underline">+ Další kontaktní osoba</button>}
        </section>
      )}

      {typ === "FO" && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold">Spolunájemníci</h2>
          <p className="text-xs text-slate-500">Další dospělé osoby, které budou uvedeny ve smlouvě (např. partner). Pokud nikdo, nechte prázdné.</p>
          {Array.from({ length: spolu }).map((_, i) => (
            <div key={i} className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-5">
              <input name="sn_jmeno" placeholder="Jméno" className="pole" required /><input name="sn_prijmeni" placeholder="Příjmení" className="pole" required />
              <input name="sn_datum_narozeni" type="date" className="pole" title="Datum narození" />
              <input name="sn_email" type="email" placeholder="E-mail" className="pole" /><input name="sn_telefon" type="tel" placeholder="Telefon" className="pole" />
            </div>))}
          {spolu < 5 && <button type="button" onClick={() => setSpolu((x) => x + 1)} className="text-sm text-blue-700 hover:underline">+ Přidat spolunájemníka</button>}
        </section>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <label className="block"><span className="stitek">Poznámka pro správce</span>
          <textarea name="poznamka" rows={3} maxLength={1000} placeholder="Např. počet osob v bytě, domácí zvíře, požadovaný termín nastěhování…" className="pole" /></label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="souhlas" required className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Souhlasím se zpracováním uvedených osobních údajů za účelem přípravy a plnění nájemní smlouvy a správy nájmu. Údaje nebudou předány třetím osobám mimo pronajímatele a správce.</span>
        </label>
        {stav.chyba && <div ref={chybaRef} className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{stav.chyba}</div>}
        <button disabled={odesila} className="tlacitko w-full justify-center py-3 text-base disabled:opacity-60">{odesila ? "Odesílám…" : "Odeslat údaje"}</button>
      </section>
    </form>
  );
}
