// supabase/functions/validate-adhesion/index.ts
// -----------------------------------------------------------------------------
// Gestion admin des demandes d'adhésion (onglet « Adhésions » du panel admin).
// Auth : admin_password dans le body (même pattern que admin-query).
//
// Actions :
//   list     : toutes les demandes + chiens (tri date desc)
//   detail   : une demande + URL signée temporaire de l'attestation RC
//   get_facture_existante : pour des demandes en attente, cherche une facture
//              2027 déjà faite dans le fichier des réinscriptions (email ou
//              nom). Lecture seule. Ajouté le 02.12.2026 : les membres déjà
//              facturés le 23.11 remplissent le formulaire pour avoir un compte.
//   validate : crée le compte (lien d'invitation vers caniplus.ch/espace, où
//              le membre choisit son mot de passe), crée les chiens, passe la
//              demande en 'validee', ajoute le membre au fichier des
//              réinscriptions 2027 (qui donne le numéro de facture), envoie la
//              facture PDF avec QR-facture, puis l'e-mail de bienvenue.
//              Avec sans_facture=true : compte, chiens et lien d'activation
//              seulement, aucune ligne ni facture ; la ligne existante du
//              membre reçoit « Compte site créé le … » en colonne K.
//   refuse   : passe en 'refusee' (motif facultatif), e-mail courtois au demandeur
// -----------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { encode as base64 } from 'https://deno.land/std@0.177.0/encoding/base64.ts';
import PDFDocument from 'npm:pdfkit@0.17.1';
import { SwissQRBill } from 'npm:swissqrbill@4.2.0/pdf';
import { facturePdf, lignesCotisation } from '../_shared/facture.ts';
import { appelerScript, lireScript, logoClub } from '../_shared/sheets.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BUCKET = 'attestations-rc';
const BREVO_API_URL = 'https://api.brevo.com/v3';
const SENDER = { name: 'CaniPlus', email: 'info@caniplus.ch' };
// Depuis la fin de l'app (novembre 2026), le compte s'ouvre sur le site :
// espace.js reconnaît type=invite et propose de choisir un mot de passe.
const ESPACE_URL = 'https://caniplus.ch/espace';

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function ok(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
function fail(message: string, status = 400) { return ok({ error: message }, status); }

// Cotisation 2027, barème par foyer : 200 CHF le 1er chien, 150 le 2e, 100
// dès le 3e. Décision de Tiffany (28.11.2026) :
//   - une adhésion validée avant le 1er janvier 2027 paie 2027 en entier,
//     le mois de décembre 2026 est offert ;
//   - dès le 30 juin 2027, moitié prix (100 / 75 / 50), comme en 2026.
// Le même montant part dans le mail de bienvenue et dans la facture du
// fichier des réinscriptions (ajouterAuFichier), pour qu'ils ne divergent pas.
const DEMI_TARIF_2027 = new Date('2027-06-30T00:00:00+02:00');

function cotisationCalc(nbChiens: number, d = new Date()): { annee: number; total: number; detail: string; demi: boolean } {
  const n = Math.max(nbChiens, 1);
  const demi = d >= DEMI_TARIF_2027;
  const f = demi ? 0.5 : 1;
  const total = (200 + (n >= 2 ? 150 : 0) + (n >= 3 ? (n - 2) * 100 : 0)) * f;
  const bareme = demi ? '100 CHF le 1er chien, 75 le 2e, 50 dès le 3e' : '200 CHF le 1er chien, 150 le 2e, 100 dès le 3e';
  const detail = `${n} chien${n > 1 ? 's' : ''} · ${bareme}${demi ? ' · demi-tarif, adhésion en cours d\'année' : ''}`;
  return { annee: 2027, total, detail, demi };
}

async function sendBrevoEmail(
  to: { email: string; name: string },
  subject: string,
  html: string,
  extra: { attachment?: { name: string; content: string }[]; bcc?: { email: string }[] } = {},
) {
  const apiKey = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!apiKey) return { ok: false, error: 'BREVO_API_KEY manquante' };
  const r = await fetch(`${BREVO_API_URL}/smtp/email`, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', 'accept': 'application/json' },
    body: JSON.stringify({ sender: SENDER, to: [to], subject, htmlContent: html, ...extra }),
  });
  if (!r.ok) {
    let msg = `Brevo ${r.status}`;
    try { const j = await r.json(); if (j?.message) msg = j.message; } catch { /* noop */ }
    return { ok: false, error: msg };
  }
  return { ok: true };
}

function wrapEmail(inner: string) {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F8F5F0;font-family:Inter,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8F5F0;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
      <tr><td style="padding:24px 32px;background:#1F1F20;">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#2BABE1;font-weight:600;">CaniPlus &middot; Ballaigues</p>
      </td></tr>
      <tr><td style="padding:32px;">${inner}</td></tr>
      <tr><td style="padding:18px 32px;background:#F8F5F0;font-size:12px;color:#6b7280;text-align:center;">
        CaniPlus &middot; Club canin de Ballaigues &middot; caniplus.ch
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

// Bas du mail de bienvenue selon la facture :
//   'separee' : une facture part dans un autre mail (cas normal) ;
//   'deja'    : membre déjà facturé, rien à payer de plus ;
//   'main'    : facture à faire à la main, on n'en parle pas.
function emailValidationHtml(prenom: string, actionLink: string, facture: 'separee' | 'deja' | 'main' = 'separee') {
  const bas = facture === 'deja'
    ? 'Ton compte CaniPlus est prêt. Ta cotisation 2027 est déjà réglée ou facturée, tu n\'as rien d\'autre à faire.'
    : facture === 'separee' ? 'Ta facture de cotisation t\'arrive dans un mail séparé.' : '';
  return wrapEmail(`
        <h2 style="margin:0 0 14px 0;font-family:Georgia,serif;font-size:22px;color:#1F1F20;">Ton adhésion CaniPlus est confirmée</h2>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          Bienvenue au club, ${esc(prenom)} ! Ton compte CaniPlus est créé.
          Clique sur le bouton pour choisir ton mot de passe : tu arrives ensuite
          dans ton espace sur caniplus.ch, où tu trouves la bibliothèque des
          fiches pratiques et des articles de fond, accessible avec
          l'abonnement ou fiche par fiche.
        </p>
        <div style="margin:0 0 18px 0;">
          <a href="${actionLink}" style="display:inline-block;background:#176E94;color:#FFFFFF;padding:14px 26px;border-radius:10px;text-decoration:none;font-weight:600;font-size:15px;">Accéder à mon espace</a>
        </div>
        <p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:#6b7280;">
          Ce lien d'activation est personnel et valable quelques jours. S'il a expiré,
          va sur <a href="${ESPACE_URL}" style="color:#176E94;">caniplus.ch/espace</a> et utilise « Mot de passe oublié » avec cette adresse e-mail.
        </p>
        ${bas ? `<p style="margin:0;font-size:14px;line-height:1.6;color:#374151;">${bas}</p>` : ''}`);
}

// ─── Fichier « Réinscriptions CaniPlus 2027 » (Google Sheets) ──────────────
// Une adhésion validée y ajoute une ligne membre et une facture C2027-NNN,
// via le script Apps Script du fichier (docs/apps-script/reinscriptions-2027.gs).
// Non bloquant : si le fichier ne répond pas, la validation reste faite et
// l'admin affiche « à faire à la main ». Le script refuse les doublons
// (email ou nom) : il répond « doublon » avec le numéro existant.
async function ajouterAuFichier(adhesion: any, chiens: string[]) {
  const j = await appelerScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '', {
    nom: adhesion.nom,
    prenom: adhesion.prenom,
    email: adhesion.email,
    chiens,
    envoi: adhesion.invoice_method === 'papier' ? 'papier' : 'mail',
    adresse: [adhesion.adresse, adhesion.npa_localite].filter(Boolean).join(', '),
    montant: cotisationCalc(chiens.length).total,
    date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }),
  });
  if (!j.ok) console.error('[validate-adhesion] fichier :', j.error);
  return { ok: !!j.ok, statut: j.statut ?? null, facture: j.facture ?? null, montant: j.montant ?? null, echeance: j.echeance ?? null, error: j.error ?? null };
}

// ─── Facture PDF ───────────────────────────────────────────────────────────
// Le numéro et l'échéance viennent du fichier des réinscriptions : c'est lui
// qui fait foi. Sans numéro, aucune facture ne part (pas de risque de doublon) ;
// Tiffany la fait à la main.
function emailFactureHtml(echeance: string) {
  return wrapEmail(`
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">Bonjour,</p>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          Tu trouveras ci-joint ta facture pour la cotisation 2027 du Club canin de Ballaigues, CaniPlus.
        </p>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          Le plus simple pour payer est de scanner le code QR en bas de la facture avec ton app bancaire, d'ici au ${echeance}.
        </p>
        <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#374151;">
          Bienvenue au club, et à bientôt sur le terrain !
        </p>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#374151;">
          Tiffany Cotting<br>Club canin de Ballaigues, CaniPlus
        </p>`);
}

function emailFacturePapierHtml(numero: string, nom: string, adresse: string, echeance: string) {
  return wrapEmail(`
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          ${nom} a demandé une facture papier. La facture ${numero} est en pièce jointe, à imprimer et poster.
        </p>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          Adresse : ${adresse || 'non renseignée'}<br>Échéance : ${echeance}
        </p>`);
}

async function envoyerFacture(adhesion: any, chiens: string[], sheet: any) {
  if (!sheet?.ok || sheet.statut !== 'ajoute' || !sheet.facture || !sheet.echeance) {
    return sheet?.statut === 'doublon'
      ? { envoyee: false, raison: 'doublon', numero_existant: sheet.facture ?? null }
      : { envoyee: false, raison: 'numero_introuvable' };
  }
  const numero = String(sheet.facture);
  const nom = `${adhesion.prenom} ${adhesion.nom}`.trim();
  const papier = adhesion.invoice_method === 'papier';
  const adresse = [adhesion.adresse, adhesion.npa_localite].filter(Boolean).join(', ');
  const { total, demi } = cotisationCalc(chiens.length);
  let pdf: Uint8Array;
  try {
    pdf = await facturePdf({ PDFDocument, SwissQRBill }, {
      numero, nom, adresse: papier ? adresse : null,
      intitule: 'Cotisation annuelle 2027, cours collectifs',
      lignes: lignesCotisation(chiens, demi),
      message: `Cotisation 2027, ${numero}, ${nom}`,
      montant: Number(sheet.montant ?? total), date: new Date(), echeance: String(sheet.echeance), logo: await logoClub(),
    });
  } catch (e) {
    console.error('[validate-adhesion] PDF :', (e as Error).message);
    return { envoyee: false, numero, raison: 'pdf', error: (e as Error).message };
  }
  const contenu = base64(pdf);
  const nomFichier = `Facture ${numero} - ${nom}.pdf`;
  const pj = { attachment: [{ name: nomFichier, content: contenu }] };
  const mail = papier
    ? await sendBrevoEmail({ email: SENDER.email, name: 'CaniPlus' }, `À imprimer et poster : facture ${numero}`,
      emailFacturePapierHtml(numero, nom, adresse, String(sheet.echeance)), pj)
    : await sendBrevoEmail({ email: adhesion.email, name: nom }, `CaniPlus, cotisation 2027 (facture ${numero})`,
      emailFactureHtml(String(sheet.echeance)), { ...pj, bcc: [{ email: SENDER.email }] });

  // Dépôt dans le dossier Drive des factures (non bloquant).
  const drive = await appelerScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '',
    { action: 'pdf', facture: numero, nom, pdf: contenu });
  if (!drive?.ok) console.error('[validate-adhesion] dépôt Drive :', JSON.stringify(drive));

  return { envoyee: !!mail.ok, numero, echeance: sheet.echeance, destinataire: papier ? 'info' : 'membre', mail, drive };
}

function emailRefusHtml(prenom: string, motif: string | null) {
  return wrapEmail(`
        <h2 style="margin:0 0 14px 0;font-family:Georgia,serif;font-size:22px;color:#1F1F20;">Ta demande d'adhésion CaniPlus</h2>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#374151;">
          Bonjour ${prenom},<br><br>
          Merci pour l'intérêt que tu portes à CaniPlus. Après examen, le comité ne peut
          pas donner suite à ta demande d'adhésion pour le moment.
        </p>
        ${motif ? `<div style="background:#F8F5F0;border-radius:12px;padding:16px 20px;margin:0 0 14px 0;">
          <p style="margin:0;font-size:14px;line-height:1.6;color:#374151;"><strong>Motif :</strong> ${motif}</p>
        </div>` : ''}
        <p style="margin:0;font-size:14px;line-height:1.6;color:#6b7280;">
          Une question ? Réponds simplement à cet e-mail, on en discute volontiers.
        </p>`);
}


// ─── Auth duale : JWT d'un compte admin (nouveau) OU mot de passe legacy ───
async function isAdminAuthorized(req, supabase, admin_password) {
  const expected = Deno.env.get('ADMIN_PASSWORD') ?? '';
  if (admin_password && expected && admin_password === expected) return true;
  try {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!jwt) return false;
    const { data } = await supabase.auth.getUser(jwt);
    const uid = data?.user?.id;
    if (!uid) return false;
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', uid).maybeSingle();
    return prof?.role === 'admin';
  } catch (_e) { return false; }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non autorisée', 405);

  let body: any = {};
  try { body = await req.json(); } catch { return fail('Corps de requête invalide'); }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  const action = body?.action;
  const payload = body?.payload ?? {};

  // Lecture seule « get_facture_existante » : aussi avec la clé serveur
  // (en-tête x-cle-serveur = CRON_SECRET), pour les contrôles faits depuis la
  // base. Toute autre action exige un compte admin.
  const cleServeur = req.headers.get('x-cle-serveur') ?? '';
  const cron = Deno.env.get('CRON_SECRET') ?? '';
  const lectureServeur = action === 'get_facture_existante' && !!cron && cleServeur === cron;
  if (!lectureServeur && !(await isAdminAuthorized(req, supabase, body?.admin_password))) {
    return fail('Accès refusé : connecte-toi avec un compte admin', 401);
  }

  // ------------------------------------------------------------------ LIST --
  if (action === 'list') {
    const { data, error } = await supabase
      .from('adhesions')
      .select('id, created_at, statut, nom, prenom, email, telephone, npa_localite, attestation_rc_path, valide_le, motif_refus, adhesion_chiens(id, nom, race, numero_amicus, vaccins_a_jour)')
      .order('created_at', { ascending: false });
    if (error) return fail(error.message, 500);
    return ok({ adhesions: data });
  }

  // ------------------------------------------------- FACTURE DÉJÀ FAITE ? --
  // Lecture seule : le fichier des réinscriptions dit, pour chaque demande en
  // attente, si une facture 2027 existe déjà (email ou nom). Si le fichier ne
  // répond pas : verifie=false, l'admin coche « Ne pas envoyer de facture ».
  if (action === 'get_facture_existante') {
    const { data, error } = await supabase
      .from('adhesions')
      .select('id, nom, prenom, email')
      .eq('statut', 'en_attente');
    if (error) return fail(error.message, 500);
    if (!data?.length) return ok({ verifie: true, resultats: {} });
    const j = await lireScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '', {
      action: 'check',
      demandes: data.map((a) => ({ id: a.id, email: a.email, nom: a.nom, prenom: a.prenom })),
    });
    if (!j?.ok || typeof j.resultats !== 'object' || !j.resultats) {
      console.error('[validate-adhesion] check :', JSON.stringify(j).slice(0, 200));
      return ok({ verifie: false, erreur: j?.error ?? 'réponse inattendue' });
    }
    // Contrôle depuis la base (clé serveur) : les 6 derniers caractères du
    // déploiement Apps Script appelé, pour savoir lequel garder (03.12.2026).
    const dep = lectureServeur
      ? ((Deno.env.get('SHEETS_WEBHOOK_URL') ?? '').match(/\/s\/([^/]+)\/exec/)?.[1] ?? '').slice(-6)
      : undefined;
    return ok({ verifie: true, resultats: j.resultats, ...(dep !== undefined ? { deploiement: dep } : {}) });
  }

  // ---------------------------------------------------------------- DETAIL --
  if (action === 'detail') {
    const { adhesion_id } = payload;
    if (!adhesion_id) return fail('adhesion_id requis');
    const { data, error } = await supabase
      .from('adhesions')
      .select('*, adhesion_chiens(*)')
      .eq('id', adhesion_id)
      .single();
    if (error || !data) return fail('Demande introuvable', 404);

    let attestation_url: string | null = null;
    if (data.attestation_rc_path) {
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(data.attestation_rc_path, 3600);
      attestation_url = signed?.signedUrl ?? null;
    }
    const { finalize_token: _ft, ...safe } = data;
    return ok({ adhesion: safe, attestation_url });
  }

  // -------------------------------------------------------------- VALIDATE --
  if (action === 'validate') {
    const { adhesion_id, valide_par } = payload;
    // Seul un « non » explicite envoie une facture : sans la case, on n'en
    // envoie pas (règle du 02.12.2026, jamais deux factures au même membre).
    const sansFacture = payload.sans_facture !== false;
    if (!adhesion_id) return fail('adhesion_id requis');

    const { data: adhesion, error } = await supabase
      .from('adhesions')
      .select('*, adhesion_chiens(*)')
      .eq('id', adhesion_id)
      .single();
    if (error || !adhesion) return fail('Demande introuvable', 404);
    if (adhesion.statut !== 'en_attente') return fail('Cette demande a déjà été traitée.');

    const fullName = `${adhesion.prenom} ${adhesion.nom}`.trim();
    const [npa, ...locParts] = String(adhesion.npa_localite ?? '').trim().split(/\s+/);
    const localite = locParts.join(' ');

    // 1. Compte : lien d'invitation (crée l'utilisateur si besoin).
    //    Le trigger handle_new_user lit full_name + user_type dans les metadata.
    let userId: string | null = null;
    let actionLink: string | null = null;
    const inviteRes = await supabase.auth.admin.generateLink({
      type: 'invite',
      email: adhesion.email,
      options: {
        data: { full_name: fullName, user_type: 'member' },
        redirectTo: ESPACE_URL,
      },
    });
    if (inviteRes.error) {
      // L'utilisateur existe peut-être déjà → lien magique à la place
      const magicRes = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email: adhesion.email,
        options: { redirectTo: ESPACE_URL },
      });
      if (magicRes.error) {
        return fail(`Création du compte impossible : ${inviteRes.error.message}`, 500);
      }
      userId = magicRes.data.user?.id ?? null;
      actionLink = magicRes.data.properties?.action_link ?? null;
    } else {
      userId = inviteRes.data.user?.id ?? null;
      actionLink = inviteRes.data.properties?.action_link ?? null;
    }
    if (!userId || !actionLink) return fail('Création du compte incomplète.', 500);

    // 2. Profil : le formulaire d'adhésion est la source de la liste clients du
    //    club, donc tout ce qu'il collecte est recopié ici — c'est ce que lit
    //    l'export « liste clients » du panel admin.
    //    onboarding_done : la demande contient déjà tout ce que l'onboarding de
    //    l'app demanderait, et les chiens sont créés juste en dessous. Sans ça,
    //    le membre repasserait par l'onboarding et créerait des doublons.
    //    course_type 'group' : le club ne propose que des cours de groupe.
    await supabase.from('profiles').update({
      user_type: 'member',
      full_name: fullName,
      onboarding_done: true,
      course_type: 'group',
      street_address: adhesion.adresse ?? null,
      phone: adhesion.telephone ?? null,
      // Une attestation a été fournie et vérifiée : la RC privée est acquise.
      has_rc_insurance: !!adhesion.attestation_rc_path,
      image_rights: adhesion.consentement_photos === true,
      invoice_method: adhesion.invoice_method ?? 'mail',
      ...(npa && /^\d{4}$/.test(npa) ? { postal_code: npa } : {}),
      ...(localite ? { city: localite } : {}),
    }).eq('id', userId);

    // 3. Chiens : profils pré-remplis dans l'app
    const chiens = adhesion.adhesion_chiens ?? [];
    for (const c of chiens) {
      const birthYear = c.date_naissance ? new Date(c.date_naissance).getFullYear() : null;
      const { data: existingDog } = await supabase
        .from('dogs')
        .select('id')
        .eq('owner_id', userId)
        .ilike('name', c.nom)
        .maybeSingle();
      if (!existingDog) {
        await supabase.from('dogs').insert({
          owner_id: userId,
          name: c.nom,
          breed: c.race,
          birth_date: c.date_naissance,
          birth_year: birthYear,
          chip_number: c.numero_amicus,
          sex: c.sexe ?? null,
          reproductive_status: c.etat ?? null,
          acquisition_date: c.date_acquisition ?? null,
          origin_country: c.provenance ?? null,
          vaccinated: c.vaccins_a_jour,
          // Le carnet détaillé se remplit dans l'app ; en attendant on garde la
          // date de rappel déclarée, sinon elle serait perdue à la validation.
          last_booster_date: c.date_dernier_rappel ?? null,
        });
      }
    }

    // 4. Statut de la demande
    const { error: upErr } = await supabase
      .from('adhesions')
      .update({
        statut: 'validee',
        valide_par: valide_par || 'admin',
        valide_le: new Date().toISOString(),
        user_id: userId,
      })
      .eq('id', adhesion_id);
    if (upErr) return fail(upErr.message, 500);

    const nomsChiens = chiens.map((c: any) => c.nom).filter(Boolean);
    let sheet: any = null;
    let facture: any;
    let compte: any = null;
    if (sansFacture) {
      // 5-6 bis. Déjà facturé : aucun ajout au fichier, aucun numéro, aucune
      // facture. On note seulement le compte sur la ligne existante (K).
      compte = await lireScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '', {
        action: 'compte', email: adhesion.email, nom: adhesion.nom, prenom: adhesion.prenom,
        date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }),
      });
      if (!compte?.ok) console.error('[validate-adhesion] note compte :', JSON.stringify(compte).slice(0, 200));
      facture = { envoyee: false, raison: 'deja_facture' };
    } else {
      // 5. Fichier des réinscriptions 2027 (non bloquant) : numéro et échéance.
      //    Le script répond « doublon » s'il reconnaît le membre (email ou nom).
      sheet = await ajouterAuFichier(adhesion, nomsChiens);
      // 6. Facture PDF, seulement avec un numéro neuf donné par le fichier
      facture = await envoyerFacture(adhesion, nomsChiens, sheet);
    }
    const dejaFacture = sansFacture || sheet?.statut === 'doublon';

    // Numéro de la facture de ce compte, pour « Ma cotisation 2027 » dans
    // l'espace (table cotisations, lue par ma-cotisation). Non bloquant.
    let numero: string | null = sheet?.facture ?? null;
    if (sansFacture) {
      const r = await lireScript(Deno.env.get('SHEETS_WEBHOOK_URL') ?? '', Deno.env.get('SHEETS_WEBHOOK_TOKEN') ?? '', {
        action: 'check', email: adhesion.email, nom: adhesion.nom, prenom: adhesion.prenom,
      });
      numero = r?.ok ? (r.facture ?? null) : null;
    }
    if (numero) {
      const { error: cErr } = await supabase.from('cotisations')
        .upsert({ user_id: userId, annee: 2027, facture: String(numero) }, { onConflict: 'user_id,annee' });
      if (cErr) console.error('[validate-adhesion] cotisations :', cErr.message);
    }

    // 7. E-mail de bienvenue avec le lien d'activation
    const emailResult = await sendBrevoEmail(
      { email: adhesion.email, name: fullName },
      'Ton adhésion CaniPlus est confirmée',
      emailValidationHtml(adhesion.prenom, actionLink, dejaFacture ? 'deja' : facture?.envoyee ? 'separee' : 'main'),
    );

    return ok({ success: true, user_id: userId, email: emailResult, sans_facture: sansFacture, sheet, facture, compte, numero });
  }

  // ---------------------------------------------------------------- REFUSE --
  if (action === 'refuse') {
    const { adhesion_id, motif, valide_par } = payload;
    if (!adhesion_id) return fail('adhesion_id requis');

    const { data: adhesion, error } = await supabase
      .from('adhesions')
      .select('id, prenom, nom, email, statut')
      .eq('id', adhesion_id)
      .single();
    if (error || !adhesion) return fail('Demande introuvable', 404);
    if (adhesion.statut !== 'en_attente') return fail('Cette demande a déjà été traitée.');

    const { error: upErr } = await supabase
      .from('adhesions')
      .update({
        statut: 'refusee',
        motif_refus: typeof motif === 'string' && motif.trim() !== '' ? motif.trim() : null,
        valide_par: valide_par || 'admin',
        valide_le: new Date().toISOString(),
      })
      .eq('id', adhesion_id);
    if (upErr) return fail(upErr.message, 500);

    const emailResult = await sendBrevoEmail(
      { email: adhesion.email, name: `${adhesion.prenom} ${adhesion.nom}` },
      'Ta demande d\'adhésion CaniPlus',
      emailRefusHtml(adhesion.prenom, typeof motif === 'string' && motif.trim() !== '' ? motif.trim() : null),
    );

    return ok({ success: true, email: emailResult });
  }

  return fail(`Action inconnue : ${action}`);
});
