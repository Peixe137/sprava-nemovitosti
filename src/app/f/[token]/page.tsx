import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { FormularNajemnika } from "./FormularNajemnika";

export const metadata: Metadata = { title: "Údaje nájemníka", robots: { index: false, follow: false } };

type Info = { stav: string; nemovitost?: string; adresa?: string | null; logo?: string | null; platny_do?: string };

/** Veřejný formulář pro nového nájemníka (bez přihlášení, jen s platným odkazem). */
export default async function Formular({ params }: PageProps<"/f/[token]">) {
  const { token } = await params;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("formular_nacist", { p_token: token });
  const info = (data ?? { stav: "neexistuje" }) as Info;
  const logo = info.logo ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/loga/${info.logo}` : null;
  const zprava: Record<string, string> = {
    neexistuje: "Tento odkaz neexistuje. Zkontrolujte, že jste ho zkopírovali celý.",
    vyprsel: "Platnost odkazu vypršela. Požádejte správce o nový.",
    vyplneno: "Formulář už byl odeslán. Děkujeme – správce se vám ozve.",
    zruseno: "Tento odkaz byl zrušen. Požádejte správce o nový.",
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt="Logo" className="h-12 max-w-[220px] object-contain" />
            : <div className="text-xl font-semibold tracking-tight">mujmakler<span className="text-blue-600">.cz</span></div>}
          <span className="text-xs text-slate-500">Zabezpečený formulář</span>
        </header>
        {info.stav !== "cekame" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-slate-700">{zprava[info.stav] ?? zprava.neexistuje}</p>
          </div>
        ) : (
          <FormularNajemnika token={token} nemovitost={info.nemovitost ?? ""} adresa={info.adresa ?? ""} platnyDo={info.platny_do ?? ""} />
        )}
      </div>
    </main>
  );
}
