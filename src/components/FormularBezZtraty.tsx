"use client";
import { createContext, useContext, useRef, useState, useTransition } from "react";
import Link from "next/link";

export const UkladaniKontext = createContext(false);
export const useUkladani = () => useContext(UkladaniKontext);

type Akce = (f: FormData) => Promise<{ chyba: string } | void>;

/**
 * Formulář, který při chybě nic nesmaže: vyplněné údaje zůstanou,
 * chyba se ukáže v okně a uživatel ji opraví, nebo formulář opustí.
 */
export function FormularBezZtraty({ action, zpet, className, children }: { action: Akce; zpet: string; className?: string; children: React.ReactNode }) {
  const [chyba, setChyba] = useState<string | null>(null);
  const [uklada, start] = useTransition();
  const okno = useRef<HTMLDialogElement>(null);

  const odeslat = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => {
      const r = await action(data);
      if (r?.chyba) { setChyba(r.chyba); okno.current?.showModal(); }
    });
  };

  return (
    <UkladaniKontext.Provider value={uklada}>
      <form onSubmit={odeslat} className={className}>{children}</form>
      <dialog ref={okno} onClose={() => setChyba(null)} className="m-auto max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40">
        <div className="p-6">
          <h2 className="text-lg font-semibold">Je potřeba opravit</h2>
          <p className="mt-2 text-sm text-slate-700">{chyba}</p>
          <p className="mt-2 text-xs text-slate-500">Nic se neuložilo. Vyplněné údaje zůstaly ve formuláři.</p>
          <div className="mt-5 flex justify-end gap-3">
            <Link href={zpet} className="tlacitko-svetle">Opustit formulář</Link>
            <button type="button" autoFocus onClick={() => okno.current?.close()} className="tlacitko">Opravit</button>
          </div>
        </div>
      </dialog>
    </UkladaniKontext.Provider>
  );
}
