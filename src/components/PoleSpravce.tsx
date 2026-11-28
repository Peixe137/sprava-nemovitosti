import { supabaseServer } from "@/lib/supabase/server";

export type Clen = { user_id: string; email: string; role: string; jmeno: string | null };
const ROLE: Record<string, string> = { majitel: "administrátor", spravce: "správce", ucetni: "účetní", udrzbar: "údržbář", host: "host" };

export async function clenove(): Promise<Clen[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("clenove_organizace");
  return ((data ?? []) as Clen[]).filter((c) => c.role !== "host");
}
export const jmenoClena = (c?: Clen | null) => (c ? c.jmeno || c.email : "–");

/** Výběr uživatele aplikace (správce nemovitosti, zodpovědný za úkol). Výchozí = administrátor. */
export async function PoleSpravce({ name = "spravce_id", vychozi, label = "Správce" }: { name?: string; vychozi?: string | null; label?: string }) {
  const lide = await clenove();
  const admin = lide.find((c) => c.role === "majitel");
  return (
    <label className="block"><span className="stitek">{label}</span>
      <select name={name} defaultValue={vychozi ?? admin?.user_id ?? ""} className="pole">
        {lide.map((c) => <option key={c.user_id} value={c.user_id}>{jmenoClena(c)} ({ROLE[c.role] ?? c.role})</option>)}
      </select></label>
  );
}
