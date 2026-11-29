"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ruianHledat } from "@/app/actions/ruian";
import { ruianFormular } from "@/app/f/actions";
import type { NalezenaAdresa } from "@/lib/ruian";

/** Pole adresy s našeptávačem z RÚIAN; adresu jde napsat i ručně (např. zahraniční). */
export function AdresaPole({ name = "adresa", vychozi = "", label = "Adresa / sídlo", className = "", token, povinne }: { name?: string; vychozi?: string; label?: string; className?: string; token?: string; povinne?: boolean }) {
  const pole = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [psano, setPsano] = useState(false);
  const [vysledky, setVysledky] = useState<NalezenaAdresa[]>([]);
  const [nacita, start] = useTransition();
  const obal = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hledat = psano && text.trim().length >= 3;
    const t = setTimeout(() => hledat ? start(async () => setVysledky(token ? await ruianFormular(token, text) : await ruianHledat(text))) : setVysledky([]), hledat ? 350 : 0);
    return () => clearTimeout(t);
  }, [text, psano]);

  return (
    <div ref={obal} className={`relative ${className}`}
      onBlur={(e) => { if (!obal.current?.contains(e.relatedTarget as Node)) setVysledky([]); }}>
      <label className="block"><span className="stitek">{label}</span>
        <input ref={pole} name={name} defaultValue={vychozi} required={povinne} autoComplete="off" className="pole" placeholder="Začněte psát – nabídne adresy z RÚIAN, nebo napište ručně"
          onInput={(e) => { setText(e.currentTarget.value); setPsano(e.nativeEvent instanceof InputEvent); }} /></label>
      {nacita && <span className="absolute top-8 right-3 text-xs text-slate-400">hledám…</span>}
      {vysledky.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          {vysledky.map((a) => (
            <li key={`${a.x},${a.y}`}>
              <button type="button" onMouseDown={(e) => e.preventDefault() /* Safari: klik nesmí shodit seznam dřív, než se vybere */}
                onClick={() => { if (pole.current) pole.current.value = a.adresa; setPsano(false); setVysledky([]); }}
                className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50">{a.adresa}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
