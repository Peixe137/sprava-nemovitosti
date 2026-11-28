"use client";
import { useEffect, useRef } from "react";

/** Hlídá ve formuláři, aby „do“ nebylo dřív než „od“ – chyba se ukáže hned, data se neztratí. */
export function KontrolaObdobi({ od = "datum_od", doo = "datum_do" }: { od?: string; doo?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const a = form.elements.namedItem(od) as HTMLInputElement | null;
    const b = form.elements.namedItem(doo) as HTMLInputElement | null;
    if (!a || !b) return;
    const over = () => {
      b.min = a.value;
      b.setCustomValidity(a.value && b.value && b.value < a.value ? "Datum „do“ je dřív než „od“. Opravte ho, nebo nechte prázdné." : "");
    };
    a.addEventListener("input", over); b.addEventListener("input", over); over();
    return () => { a.removeEventListener("input", over); b.removeEventListener("input", over); };
  }, [od, doo]);
  return <span ref={ref} hidden />;
}
