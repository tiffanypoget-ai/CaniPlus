// supabase/functions/rallye-inscription/index.ts
// Inscription au Rallye canin de Ballaigues depuis le site vitrine, sans compte.
//
// Organisateur et encaisseur : Club canin de Ballaigues, CaniPlus (compte
// PostFinance du club). Depuis le 29.11.2026 : plus de TWINT, une facture QR
// envoyée toute seule, payable dans les 14 jours (au plus tard le 12 mars
// 2027). Les paiements sont pointés à la main dans le fichier Google Sheets.
//
// Flux :
//   1. Valide tout (mêmes règles que le formulaire, plus strictes au besoin).
//   2. Enregistre l'inscription en 'en_attente' et ses chiens, tout de suite.
//   3. Ajoute la ligne au fichier « Inscriptions Rallye 2027 » (Apps Script),
//      qui renvoie le numéro de facture R2027-NNN et l'échéance : ce sont eux
//      qui font foi.
//   4. Facture PDF avec QR (même générateur que les cotisations), envoyée par
//      mail avec copie cachée à info@caniplus.ch, puis rangée dans le Drive.
//   Si le fichier ne répond pas : pas de facture (jamais de numéro en double),
//   et un mail à info@caniplus.ch pour traiter l'inscription à la main.
//
// Appelée depuis le site public avec la clé anon (un JWT valide) : la
// fonction peut donc rester déployée avec verify_jwt=true.
//
// 30.11.2026 (sécurité) : au plus 10 inscriptions par heure depuis une même
// adresse IP et 5 par heure pour une même adresse email (fonction SQL
// limiter_appel). Un club qui inscrit plusieurs familles depuis le même
// ordinateur reste large ; un robot est arrêté avant d'écrire en base ou
// d'envoyer des mails.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { encode as base64 } from 'https://deno.land/std@0.177.0/encoding/base64.ts';
import { SwissQRBill } from 'npm:swissqrbill@4.2.0/pdf';
import PDFDocument from 'npm:pdfkit@0.17.1';
import { facturePdf, lignesRallye } from '../_shared/facture.ts';
import { appelerScript, logoClub } from '../_shared/sheets.ts';
import {
  CONSIGNES_VERSION, CONTACT_EMAIL, FIN_INSCRIPTIONS, MAX_CHIENS, PARCOURS, PRIX_PAR_CHIEN_CHF,
  RALLYE_EDITION, DEBUT_INSCRIPTIONS, RALLYE_INSCRIPTIONS_OUVERTES, TEXTE_CLOS, chargerInscription,
  emailCopieAdmin, emailInscription, emailSansFacture, sendEmail, type Chien,
} from '../_shared/rallye.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

class Refus extends Error {}

function ipAppelant(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
    || req.headers.get('cf-connecting-ip') || 'inconnue';
}
// deno-lint-ignore no-explicit-any
async function sousLaLimite(supabase: any, cle: string, max: number, fenetreS: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('limiter_appel', { p_cle: cle, p_max: max, p_fenetre_s: fenetreS });
  if (error) { console.error('[limiter_appel]', error.message); return true; } // en panne : on laisse passer
  return data === true;
}

const txt = (v: unknown, max: number): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function valider(body: Record<string, any>) {
  // Honeypot : champ invisible pour un humain. Rempli = robot.
  if (txt(body.site_web, 200)) throw new Refus('Inscription refusée.');

  const prenom = txt(body.prenom, 80);
  const nom = txt(body.nom, 80);
  const email = txt(body.email, 254).toLowerCase();
  const telephone = txt(body.telephone, 30);
  const npa = txt(body.npa, 4);
  const localite = txt(body.localite, 80);
  if (!prenom || !nom) throw new Refus('Indique ton prénom et ton nom.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Refus('Vérifie ton adresse email.');
  const telChiffres = telephone.replace(/[^\d]/g, '');
  if (!/^[+\d][\d\s./-]*$/.test(telephone) || telChiffres.length < 9 || telChiffres.length > 15) {
    throw new Refus('Vérifie ton numéro de téléphone.');
  }
  if (!/^\d{4}$/.test(String(body.npa ?? '').trim())) throw new Refus('Le NPA doit compter 4 chiffres.');
  if (!localite) throw new Refus('Indique ta localité.');

  const chiensBruts = Array.isArray(body.chiens) ? body.chiens : [];
  if (chiensBruts.length < 1) throw new Refus('Ajoute au moins un chien.');
  if (chiensBruts.length > MAX_CHIENS) throw new Refus(`${MAX_CHIENS} chiens au maximum par inscription.`);
  const chiens: Chien[] = chiensBruts.map((c: any, i: number) => {
    const n = txt(c?.nom, 60);
    if (!n) throw new Refus(`Indique le nom du chien ${i + 1}.`);
    return { nom: n, race: txt(c?.race, 80) || null, bandeau: c?.bandeau === true };
  });

  const parcours = body.parcours_prevu ? String(body.parcours_prevu) : null;
  if (parcours && !(parcours in PARCOURS)) throw new Refus('Parcours inconnu.');

  // Les cinq cases. Le serveur refuse si une seule manque, quoi que dise le navigateur.
  const cases = ['vaccination', 'vit_en_suisse', 'consignes', 'non_remboursable', 'confidentialite'];
  const accept = body.acceptations ?? {};
  if (!cases.every((k) => accept[k] === true)) {
    throw new Refus('Toutes les cases de confirmation doivent être cochées.');
  }

  return { prenom, nom, email, telephone, npa, localite, parcours, chiens };
}

// Essai avant l'ouverture du 5 janvier 2027, pour tester tout le circuit en
// vrai : seulement avec le code du secret RALLYE_ESSAI_CODE (au moins 8
// caractères). Supprimer le secret une fois le test fait ferme cette porte.
function essaiAutorise(body: Record<string, any>): boolean {
  const code = Deno.env.get('RALLYE_ESSAI_CODE') ?? '';
  return code.length >= 8 && body?.essai === code;
}


serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405);

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new Refus('Requête invalide.');
    const essai = essaiAutorise(body);
    const maintenant = new Date();
    if (!RALLYE_INSCRIPTIONS_OUVERTES && !essai) throw new Refus('Les inscriptions sont momentanément fermées.');
    if (maintenant < DEBUT_INSCRIPTIONS && !essai) throw new Refus('Les inscriptions ouvrent le 5 janvier 2027.');
    if (maintenant >= FIN_INSCRIPTIONS) throw new Refus(TEXTE_CLOS);
    const v = valider(body);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const trop = 'Trop d\'inscriptions envoyées en peu de temps. Réessaie dans une heure ou écris à info@caniplus.ch.';
    if (!(await sousLaLimite(supabase, `rallye:ip:${ipAppelant(req)}`, 10, 3600))) throw new Refus(trop);
    if (!(await sousLaLimite(supabase, `rallye:email:${v.email}`, 5, 3600))) throw new Refus(trop);

    // 1. Inscription enregistrée tout de suite, sans attendre le paiement.
    const nb = v.chiens.length;
    const montant = nb * PRIX_PAR_CHIEN_CHF;
    const { data: ins, error: insErr } = await supabase
      .from('rallye_inscriptions')
      .insert({
        edition: RALLYE_EDITION,
        prenom: v.prenom, nom: v.nom, email: v.email, telephone: v.telephone,
        npa: v.npa, localite: v.localite, parcours_prevu: v.parcours,
        nb_chiens: nb,
        consignes_acceptees_le: new Date().toISOString(),
        consignes_version: CONSIGNES_VERSION,
        montant_chf: montant,
        moyen_paiement: 'virement', // facture QR, payée par virement
        statut: 'en_attente',
        note_admin: essai ? 'Inscription test' : null,
      })
      .select('id, numero')
      .single();
    if (insErr || !ins) throw insErr ?? new Error('Insertion impossible');

    const { error: chErr } = await supabase
      .from('rallye_chiens')
      .insert(v.chiens.map((c: Chien) => ({ inscription_id: ins.id, nom: c.nom, race: c.race, bandeau: !!c.bandeau })));
    if (chErr) {
      await supabase.from('rallye_inscriptions').delete().eq('id', ins.id);
      throw chErr;
    }

    // 2. Ligne dans le fichier : numéro de facture et échéance.
    const nomsChiens = v.chiens.map((c: Chien) => c.nom);
    const avecBandeau = v.chiens.filter((c: Chien) => c.bandeau).map((c: Chien) => c.nom);
    const remarque = [
      essai ? 'Inscription test.' : '',
      avecBandeau.length ? `Bandeau souhaité : ${avecBandeau.join(', ')}.` : '',
    ].filter(Boolean).join(' ');
    const url = Deno.env.get('RALLYE_SHEETS_WEBHOOK_URL') ?? '';
    const jeton = Deno.env.get('RALLYE_SHEETS_WEBHOOK_TOKEN') ?? '';
    const fichier = await appelerScript(url, jeton, {
      nom: v.nom, prenom: v.prenom, email: v.email, telephone: v.telephone,
      chiens: nomsChiens,
      parcours: v.parcours ? PARCOURS[v.parcours] ?? v.parcours : '',
      date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }),
      montant,
      ...(remarque ? { remarque } : {}),
    });

    const charge = await chargerInscription(supabase, ins.id);
    if (!charge) throw new Error('Inscription introuvable après création');

    if (!fichier?.ok || !fichier.facture || !fichier.echeance) {
      console.error('[rallye-inscription] fichier :', JSON.stringify(fichier));
      const m = emailSansFacture(charge.ins, charge.chiens, String(fichier?.error ?? fichier?.statut ?? 'réponse vide'));
      await sendEmail(CONTACT_EMAIL, 'CaniPlus', m.subject, m.html);
      return json({ ok: true, facture: null, email: v.email });
    }

    // Doublon (même email, mêmes chiens) : rien de plus, la facture est déjà partie.
    if (fichier.statut === 'doublon') {
      await supabase.from('rallye_inscriptions').update({ statut: 'annule', note_admin: `Doublon de ${fichier.facture}` }).eq('id', ins.id);
      return json({ ok: true, doublon: true, facture: fichier.facture, email: v.email });
    }

    const numero = String(fichier.facture);
    const echeance = String(fichier.echeance); // « 15.12.2026 »
    const [jj, mm, aaaa] = echeance.split('.');
    await supabase.from('rallye_inscriptions')
      .update({ facture_numero: numero, echeance: `${aaaa}-${mm}-${jj}` })
      .eq('id', ins.id);
    const inscription = { ...charge.ins, facture_numero: numero, echeance };
    const nomComplet = `${v.prenom} ${v.nom}`;

    // 3. Facture PDF, mail, Drive.
    let pdf: string | null = null;
    try {
      pdf = base64(await facturePdf({ PDFDocument, SwissQRBill }, {
        numero, nom: nomComplet,
        intitule: 'Inscription au Rallye canin de Ballaigues, dimanche 21 mars 2027',
        lignes: lignesRallye(nomsChiens, PRIX_PAR_CHIEN_CHF),
        message: `Rallye ${RALLYE_EDITION}, ${numero}, ${nomComplet}`,
        montant, date: new Date(), echeance, logo: await logoClub(),
      }));
    } catch (e) {
      console.error('[rallye-inscription] PDF :', (e as Error).message);
    }

    if (!pdf) {
      const m = emailSansFacture(inscription, charge.chiens, `PDF impossible pour ${numero}`);
      await sendEmail(CONTACT_EMAIL, 'CaniPlus', m.subject, m.html);
      return json({ ok: true, facture: null, email: v.email });
    }

    const mail = emailInscription(inscription, charge.chiens, numero, echeance);
    const envoye = await sendEmail(v.email, nomComplet, mail.subject, mail.html,
      [{ name: `Facture ${numero} - ${nomComplet}.pdf`, content: pdf }], [CONTACT_EMAIL]);
    if (!envoye) {
      const copie = emailCopieAdmin(inscription, charge.chiens, `Le mail avec la facture ${numero} n'a pas pu partir : à renvoyer à la main.`);
      await sendEmail(CONTACT_EMAIL, 'CaniPlus', copie.subject, copie.html);
    }

    const drive = await appelerScript(url, jeton, { action: 'pdf', facture: numero, nom: nomComplet, pdf });
    if (!drive?.ok) console.error('[rallye-inscription] dépôt Drive :', JSON.stringify(drive));

    return json({ ok: true, facture: numero, echeance, montant, email: v.email });
  } catch (err) {
    if (err instanceof Refus) return json({ error: err.message }, 400);
    console.error('[rallye-inscription]', (err as any)?.message ?? JSON.stringify(err));
    return json({ error: 'L\'inscription n\'a pas pu être enregistrée. Réessaie dans quelques instants ou écris à info@caniplus.ch.' }, 500);
  }
});
