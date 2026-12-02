// supabase/functions/_shared/sheets.ts
// -----------------------------------------------------------------------------
// Appel d'un script Apps Script publié en application web (un par fichier
// Google Sheets : réinscriptions 2027, inscriptions rallye 2027). Le script
// répond par une redirection 302 vers googleusercontent : fetch la suit.
// Ne lève jamais : renvoie { ok: false, error } si le fichier ne répond pas,
// pour que l'appelant décide (pas de facture sans numéro).
// -----------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
export async function appelerScript(url: string, token: string, payload: Record<string, unknown>): Promise<any> {
  if (!url || !token) return { ok: false, error: 'fichier non configuré' };
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...payload }),
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    const texte = await r.text();
    try {
      return JSON.parse(texte);
    } catch (_e) {
      // Page HTML d'erreur Google (script non déployé, accès restreint…)
      console.error('[sheets] réponse illisible', r.status, texte.slice(0, 200));
      return { ok: false, error: `réponse illisible (${r.status})` };
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Logo du club pour l'en-tête des factures, servi par le site. */
export async function logoClub(): Promise<Uint8Array | null> {
  try {
    const r = await fetch('https://caniplus.ch/images/logo-caniplus.png', { signal: AbortSignal.timeout(8000) });
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch (_e) { return null; }
}

// Actions check et compte du script des réinscriptions (02.12.2026) : le
// jeton part dans « jeton », pas dans « token ». Une ancienne version du
// script, qui ne connaît pas ces actions, les refuse alors (« jeton ») au
// lieu de les traiter comme un ajout de membre avec facture.
// deno-lint-ignore no-explicit-any
export async function lireScript(url: string, jeton: string, payload: Record<string, unknown>): Promise<any> {
  if (!url || !jeton) return { ok: false, error: 'fichier non configuré' };
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton, ...payload }),
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    const texte = await r.text();
    try { return JSON.parse(texte); } catch (_e) { return { ok: false, error: `réponse illisible (${r.status})` }; }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
