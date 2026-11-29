// supabase/functions/mes-achats/index.ts
// -----------------------------------------------------------------------------
// « Mes achats » dans caniplus.ch/espace (29.11.2026) : les fiches à CHF 5,
// les soirées et le guide achetés par la personne connectée, avec de quoi les
// retrouver (PDF à retélécharger, replay de la soirée).
//
// Remplace get-product-download de l'app, qui faisait confiance au user_id
// envoyé par le navigateur et ne savait pas lire le stockage des fiches.
// Ici, l'identité vient du jeton de connexion (JWT) vérifié côté serveur.
//
// Achats pris en compte : ceux du compte, et ceux payés sans compte avec la
// même adresse email (achat d'une fiche avant de créer son compte, ou sans
// être connectée). Lecture seule : rien n'est modifié.
//
// Fichiers : liens signés valables 1 heure.
//   fiche  → bucket fiches-pratiques (file_path « fiches/… »)
//   soirée → bucket digital-products, fiche récap, une fois la soirée passée
//   guide  → bucket digital-products
// Replay d'une soirée : lien personnel caniplus.ch/replay?t=<replay_token>,
// la page replay dit elle-même si la vidéo est prête, disponible ou terminée.
// -----------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const DUREE_LIEN_S = 3600;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await supabase.auth.getUser(jwt);
    const user = u?.user;
    if (!user) return json({ error: 'Connecte-toi pour voir tes achats.' }, 401);
    const email = String(user.email ?? '').trim().toLowerCase();

    const champs = 'id, user_id, guest_email, status, paid_at, amount_chf, replay_token, product:digital_products(id, slug, title, category, file_path, event_date)';
    const [{ data: duCompte }, { data: sansCompte }] = await Promise.all([
      supabase.from('user_purchases').select(champs).eq('user_id', user.id).eq('status', 'paid'),
      email
        ? supabase.from('user_purchases').select(champs).is('user_id', null).ilike('guest_email', email).eq('status', 'paid')
        : Promise.resolve({ data: [] }),
    ]);

    const vus = new Set<string>();
    const achats = [...(duCompte ?? []), ...(sansCompte ?? [])]
      // deno-lint-ignore no-explicit-any
      .filter((a: any) => a.product && !vus.has(a.product.id) && vus.add(a.product.id))
      // deno-lint-ignore no-explicit-any
      .sort((a: any, b: any) => String(b.paid_at ?? '').localeCompare(String(a.paid_at ?? '')));

    const maintenant = Date.now();
    const resultat = [];
    for (const a of achats) {
      // deno-lint-ignore no-explicit-any
      const p = a.product as any;
      const soireePassee = p.category === 'soiree' && p.event_date && new Date(p.event_date).getTime() + 2 * 3600 * 1000 < maintenant;
      let pdf: string | null = null;
      const bucket = p.category === 'fiche' ? 'fiches-pratiques' : 'digital-products';
      const pdfDisponible = p.file_path && (p.category !== 'soiree' || soireePassee);
      if (pdfDisponible) {
        const { data: s } = await supabase.storage.from(bucket)
          .createSignedUrl(p.file_path, DUREE_LIEN_S, { download: `${p.slug || 'caniplus'}.pdf` });
        pdf = s?.signedUrl ?? null;
      }
      resultat.push({
        titre: p.title,
        categorie: p.category,
        date_achat: a.paid_at,
        date_soiree: p.category === 'soiree' ? p.event_date : null,
        montant: a.amount_chf,
        pdf,
        replay: p.category === 'soiree' && soireePassee && a.replay_token ? `https://caniplus.ch/replay?t=${a.replay_token}` : null,
      });
    }
    return json({ achats: resultat });
  } catch (e) {
    console.error('[mes-achats]', (e as Error).message);
    return json({ error: 'Impossible de charger tes achats pour le moment.' }, 500);
  }
});
