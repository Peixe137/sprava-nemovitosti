"use client";
import { useState } from "react";

/** Odkaz s tlačítky Kopírovat / E-mail / SMS / WhatsApp. */
export function KopirovatOdkaz({ url, predmet = "Formulář – údaje nájemníka", text = "Dobrý den, prosíme o vyplnění údajů pro nájemní smlouvu:" }: { url: string; predmet?: string; text?: string }) {
  const [hotovo, setHotovo] = useState(false);
  const zprava = `${text} ${url}`;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="pole font-mono text-xs" />
        <button type="button" className="tlacitko whitespace-nowrap"
          onClick={async () => { await navigator.clipboard.writeText(url); setHotovo(true); setTimeout(() => setHotovo(false), 2000); }}>
          {hotovo ? "✓ Zkopírováno" : "Kopírovat"}</button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <a className="tlacitko-svetle px-2 py-1" href={`mailto:?subject=${encodeURIComponent(predmet)}&body=${encodeURIComponent(zprava)}`}>✉︎ E-mail</a>
        <a className="tlacitko-svetle px-2 py-1" href={`sms:?&body=${encodeURIComponent(zprava)}`}>SMS</a>
        <a className="tlacitko-svetle px-2 py-1" href={`https://wa.me/?text=${encodeURIComponent(zprava)}`} target="_blank" rel="noopener">WhatsApp</a>
      </div>
    </div>
  );
}
