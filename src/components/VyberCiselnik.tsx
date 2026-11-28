"use client";
import { useState } from "react";

const NOVA = "__nova__";

/** Výběr z číselníku s možností doplnit novou položku (vznikne pole <name>_nova). */
export function VyberCiselnik({ name, moznosti, vychozi, prazdna, className = "pole" }: {
  name: string; moznosti: Record<string, string>; vychozi?: string; prazdna?: string; className?: string;
}) {
  const [hodnota, setHodnota] = useState(vychozi ?? (prazdna != null ? "" : Object.keys(moznosti)[0]));
  return (
    <div className="space-y-1">
      <select name={name} value={hodnota} onChange={(e) => setHodnota(e.target.value)} className={className}>
        {prazdna != null && <option value="">{prazdna}</option>}
        {Object.entries(moznosti).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        {hodnota && !(hodnota in moznosti) && hodnota !== NOVA && <option value={hodnota}>{hodnota}</option>}
        <option value={NOVA}>+ Nová položka…</option>
      </select>
      <input name={`${name}_nova`} type={hodnota === NOVA ? "text" : "hidden"} required={hodnota === NOVA}
        placeholder="Název nové položky" className={className} autoFocus={hodnota === NOVA} />
    </div>
  );
}
