// supabase/functions/ma-cotisation/index.ts
// -----------------------------------------------------------------------------
// « Ma cotisation 2027 » dans caniplus.ch/espace (03.12.2026) : la facture de
// cotisation du membre connecté, son statut et une copie PDF.
//
// L'identité vient du jeton de connexion (JWT) vérifié ici, jamais d'un
// paramètre du navigateur. La facture se cherche dans le fichier des
// réinscriptions (script Apps Script, action « facture ») :
//   - par le numéro retenu pour ce compte (table cotisations, écrite par
//     validate-adhesion), sinon
//   - par l'email du compte.
// Jamais par le nom : on ne montre pas la facture d'un homonyme.
//
// Le PDF est refait à la demande avec les données du fichier, sur le modèle
// des factures du club (même générateur que validate-adhesion). Pourquoi pas
// le PDF du Drive : les PDF du 23.11.2026 rangés dans le Drive viennent d'un
// premier lot numéroté autrement (C2027-012 à 029 décalés) ; les factures
// envoyées par mail suivent le fichier. Le fichier fait donc foi.
//
// Corps : {} pour les informations, { pdf: true } pour la copie PDF.
// -----------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { encode as base64 } from 'https://deno.land/std@0.177.0/encoding/base64.ts';
import PDFDocument from 'npm:pdfkit@0.17.1';
import { SwissQRBill } from 'npm:swissqrbill@4.2.0/pdf';
import { facturePdf, lignesCotisation } from '../_shared/facture.ts';
import { lireScript, logoClub } from '../_shared/sheets.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const ANNEE = 2027;

/** « 23.11.2026 » → Date à midi, heure suisse. */
function dateDe(txt: string): Date {
  const m = String(txt).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00+01:00`) : new Date();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const corps = await req.json().catch(() => ({}));
    // Contrôle depuis la base (clé serveur, en-tête x-cle-serveur = CRON_SECRET) :
    // l'email à consulter est donné dans le corps. Sinon, le compte connecté.
    const cron = Deno.env.get('CRON_SECRET') ?? '';
    const serveur = !!cron && (req.headers.get('x-cle-serveur') ?? '') === cron && typeof corps?.email === 'string';
    let user: { id: string | null; email: string } | null = null;
    if (serveur) {
      user = { id: null, email: String(corps.email) };
    } else {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: u } = await supabase.auth.getUser(jwt);
      if (u?.user?.email) user = { id: u.user.id, email: u.user.email };
    }
    if (!user?.email) return json({ error: 'Connecte-toi pour voir ta cotisation.' }, 401);

    const { data: c } = user.id
      ? await supabase.from('cotisations').select('facture').eq('user_id', user.id).eq('annee', ANNEE).maybeSingle()
      : { data: null };

    const f = await lireScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '', {
      action: 'facture', numero: c?.facture ?? '', email: user.email,
    });
    if (!f?.ok) {
      console.error('[ma-cotisation] fichier :', JSON.stringify(f).slice(0, 200));
      return json({ indisponible: true });
    }
    if (!f.facture) return json({ facture: null });

    const infos = {
      facture: String(f.facture), montant: f.montant, statut: f.statut || 'En attente',
      payeLe: f.payeLe || '', date: f.date, echeance: f.echeance,
    };
    if (!corps?.pdf) return json(infos);

    // Copie PDF : une ligne par chien au barème 2027 si les montants
    // concordent, sinon une seule ligne au montant du fichier.
    const chiens: string[] = Array.isArray(f.chiens) ? f.chiens : [];
    const montant = Number(f.montant) || 0;
    let lignes = lignesCotisation(chiens, false);
    if (Math.abs(lignes.reduce((s, l) => s + l.montant, 0) - montant) > 0.001) {
      lignes = [{ designation: `Cotisation 2027${chiens.length ? `, ${chiens.join(', ')}` : ''}`, montant }];
    }
    const nom = String(f.nom || '').trim();
    const pdf = await facturePdf({ PDFDocument, SwissQRBill }, {
      numero: infos.facture, nom,
      intitule: 'Cotisation annuelle 2027, cours collectifs',
      lignes,
      message: `Cotisation 2027, ${infos.facture}, ${nom}`,
      montant, date: dateDe(f.date), echeance: String(f.echeance), logo: await logoClub(),
    });
    return json({ ...infos, nomFichier: `Facture ${infos.facture} - ${nom}.pdf`, pdf: base64(pdf) });
  } catch (e) {
    console.error('[ma-cotisation]', (e as Error).message);
    return json({ indisponible: true });
  }
});
