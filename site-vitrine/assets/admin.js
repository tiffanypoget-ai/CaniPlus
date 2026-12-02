// site-vitrine/assets/admin.js
// Admin de caniplus.ch/admin (lot 5). Voir l'en-tête de admin.html.
//
// Sécurité : rien n'est décidé ici. La page masque ce qui ne concerne pas un
// admin, mais les droits réels sont vérifiés par Supabase (règles d'accès et
// fonctions qui relisent profiles.role). Ce qui vient de la base est inséré
// en texte, jamais en HTML.

const SUPABASE_URL = 'https://oncbeqnznrqummxmqxbx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9uY2JlcW56bnJxdW1teG1xeGJ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2NTY1NDAsImV4cCI6MjA5MTIzMjU0MH0.Z9A88Zv1vlmYAd18Ll2ofAZLrnqoqPkhNJ8pDzceKpk';
const BUCKET_FICHES = 'fiches-pratiques';
const DOSSIER_FICHES = 'fiches';

// Liste qui fait foi : docs/FICHES-SITE.md (décision de Tiffany, 14.11.2026).
const FICHES_SITE = [
  'Comment ton chien apprend', 'Le renforcement positif', 'Le mot marqueur', 'La règle des 3D',
  'Les zones de travail', 'Les erreurs courantes en éducation', 'Les 10 réflexes du quotidien',
  'Le rappel', 'La marche en laisse', "L'exercice du regard", 'La touche prolongée de la main',
  'Les autocontrôles - le principe', "L'autocontrôle - la main", "L'autocontrôle - la gamelle",
  "L'autocontrôle - la porte", 'La gestion de la frustration', 'La sonnette',
  'La socialisation du chiot', 'La propreté du chiot', 'Rester seul sereinement',
  'Le jeu, un outil éducatif', 'Le jeu des 3 gobelets', "Les signaux d'apaisement",
  'Les plantes toxiques', 'Les dangers à la maison', 'La chaleur et le coup de chaleur',
  'Les transports publics en Suisse', 'Vers qui se diriger',
  'Le tapis de relaxation', "L'habituation à la muselière", 'La réactivité en laisse',
  "L'en face d'urgence", 'On y va - le demi-tour', 'Vite, vite', 'Respire', 'Entre les jambes', 'Derrière',
];

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

const $ = (id) => document.getElementById(id);
const montrer = (id, oui) => { $(id).hidden = !oui; };

function el(tag, classe, texte) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texte != null) e.textContent = texte;
  return e;
}

function message(texte, genre = 'info') {
  const m = $('admMessage');
  if (!texte) { m.hidden = true; return; }
  m.textContent = texte;
  m.className = `adm-message adm-message-${genre}`;
  m.hidden = false;
}

function cle(s) {
  return (s || '').replace(/\.pdf$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}
function slug(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' })
  : '');
const chf = (n) => `${Number(n || 0).toFixed(0)} CHF`;

// ── Connexion ─────────────────────────────────────────────────────────
async function verifier() {
  montrer('vueChargement', true);
  ['vueConnexion', 'vueRefus', 'vueAdmin'].forEach((v) => montrer(v, false));
  const { data } = await sb.auth.getSession();
  const user = data && data.session ? data.session.user : null;
  montrer('admCompte', !!user);
  if (!user) {
    montrer('vueChargement', false);
    montrer('vueConnexion', true);
    return;
  }
  $('admEmail').textContent = user.email || '';
  const { data: profil } = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle();
  montrer('vueChargement', false);
  if (!profil || profil.role !== 'admin') {
    montrer('vueRefus', true);
    return;
  }
  montrer('vueAdmin', true);
  ouvrirOnglet(lireOnglet());
}

$('formConnexion').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('cxErreur');
  err.hidden = true;
  const bouton = e.submitter || e.target.querySelector('button');
  bouton.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $('cxEmail').value.trim(), password: $('cxMdp').value });
  bouton.disabled = false;
  if (error) {
    err.textContent = /invalid login/i.test(error.message) ? 'Adresse ou mot de passe incorrect.' : error.message;
    err.hidden = false;
    return;
  }
  $('cxMdp').value = '';
  verifier();
});
async function deconnecter() { await sb.auth.signOut(); message(''); verifier(); }
$('admDeconnexion').addEventListener('click', deconnecter);
$('btnChangerCompte').addEventListener('click', deconnecter);

// ── Onglets ───────────────────────────────────────────────────────────
const ONGLETS = { soirees: 'ongletSoirees', cours: 'ongletCours', adhesions: 'ongletAdhesions', rallye: 'ongletRallye', fiches: 'ongletFiches', contenu: 'ongletContenu', membres: 'ongletMembres' };
function lireOnglet() {
  const h = window.location.hash.replace('#', '');
  return ONGLETS[h] ? h : 'soirees';
}
function ouvrirOnglet(nom) {
  Object.entries(ONGLETS).forEach(([k, id]) => montrer(id, k === nom));
  document.querySelectorAll('.adm-onglet').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === nom)));
  if (window.location.hash !== `#${nom}`) history.replaceState(null, '', `#${nom}`);
  message('');
  if (nom === 'fiches') chargerFiches();
  if (nom === 'rallye') chargerRallye();
  if (nom === 'soirees') chargerSoirees();
  if (nom === 'adhesions') chargerAdhesions();
  if (nom === 'cours') chargerCours();
  if (nom === 'contenu') chargerContenu();
  if (nom === 'membres') chargerMembres();
}
document.querySelectorAll('.adm-onglet').forEach((b) => b.addEventListener('click', () => ouvrirOnglet(b.dataset.onglet)));

// ── Fiches : import des PDF ───────────────────────────────────────────
const FICHES_PAR_CLE = new Map(FICHES_SITE.map((t) => [cle(t), t]));

async function chargerFiches() {
  const ul = $('fichesListe');
  ul.replaceChildren(el('li', 'adm-aide', 'Chargement…'));
  const { data, error } = await sb.storage.from(BUCKET_FICHES).list(DOSSIER_FICHES, { limit: 200 });
  if (error) {
    ul.replaceChildren(el('li', 'adm-erreur', `Lecture impossible : ${error.message}`));
    return;
  }
  const deposes = new Map((data || []).map((f) => [f.name, f]));
  ul.replaceChildren();
  let n = 0;
  [...FICHES_SITE].sort((a, b) => a.localeCompare(b, 'fr')).forEach((titre) => {
    const f = deposes.get(`${slug(titre)}.pdf`);
    if (f) n++;
    const li = el('li', f ? 'adm-fiche adm-fiche-ok' : 'adm-fiche');
    li.append(el('span', 'adm-fiche-titre', titre));
    li.append(el('span', 'adm-fiche-etat', f ? `Déposée${f.updated_at ? ` le ${fmtDate(f.updated_at)}` : ''}` : 'Manquante'));
    ul.appendChild(li);
  });
  $('fichesCompteur').textContent = `${n} sur ${FICHES_SITE.length} déposées`;
}

$('fichesFichiers').addEventListener('change', async (e) => {
  const fichiers = Array.from(e.target.files || []);
  e.target.value = '';
  if (!fichiers.length) return;
  $('fichesChoix').textContent = `${fichiers.length} fichier${fichiers.length > 1 ? 's' : ''} en cours d'envoi…`;
  const res = $('fichesResultat');
  res.hidden = false;
  res.replaceChildren();

  // Fiches déjà lisibles dans l'espace : on y rattache le PDF (bouton
  // « Télécharger le PDF » de caniplus.ch/espace).
  const { data: catalogue } = await sb.rpc('catalogue_bibliotheque');
  const ressourceParCle = new Map((catalogue || []).filter((r) => r.type === 'fiche').map((r) => [cle(r.title), r]));

  let ok = 0;
  for (const f of fichiers) {
    const ligne = el('p', 'adm-ligne');
    res.appendChild(ligne);
    const titre = FICHES_PAR_CLE.get(cle(f.name));
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      ligne.textContent = `${f.name} : refusé, ce n'est pas un PDF.`;
      ligne.classList.add('adm-ko');
      continue;
    }
    if (!titre) {
      ligne.textContent = `${f.name} : refusé, ce nom ne correspond à aucune des 37 fiches du site.`;
      ligne.classList.add('adm-ko');
      continue;
    }
    const chemin = `${DOSSIER_FICHES}/${slug(titre)}.pdf`;
    // Lecture complète avant l'envoi. Sur Android, un fichier choisi
    // directement dans Google Drive n'est qu'un raccourci : l'envoyer tel
    // quel échouait avec « Failed to fetch » sans rien transmettre (constaté
    // le 14.11.2026, seules les requêtes OPTIONS arrivaient au serveur).
    let contenu;
    try {
      contenu = new Blob([await f.arrayBuffer()], { type: 'application/pdf' });
    } catch (_e) {
      ligne.textContent = `${f.name} : le téléphone n'a pas pu lire ce fichier. Télécharge-le d'abord sur le téléphone (Drive, puis « Télécharger »), puis choisis-le dans « Téléchargements ».`;
      ligne.classList.add('adm-ko');
      continue;
    }
    if (!contenu.size) {
      ligne.textContent = `${f.name} : fichier vide, rien n'a été envoyé.`;
      ligne.classList.add('adm-ko');
      continue;
    }
    const { error } = await sb.storage.from(BUCKET_FICHES).upload(chemin, contenu, { upsert: true, contentType: 'application/pdf' });
    if (error) {
      ligne.textContent = /failed to fetch|network/i.test(error.message)
        ? `${f.name} : l'envoi a été coupé (connexion ou fichier illisible). Réessaie avec ce fichier seul, après l'avoir téléchargé sur le téléphone.`
        : `${f.name} : échec de l'envoi (${error.message}).`;
      ligne.classList.add('adm-ko');
      continue;
    }
    const ressource = ressourceParCle.get(cle(titre));
    if (ressource) await sb.from('resources').update({ storage_path: chemin }).eq('id', ressource.id);
    ligne.textContent = `${titre} : déposée${ressource ? ', et reliée à la fiche de l\'espace' : ''}.`;
    ligne.classList.add('adm-ok');
    ok++;
  }
  $('fichesChoix').textContent = `${ok} sur ${fichiers.length} déposé${ok > 1 ? 's' : ''}.`;
  chargerFiches();
});

// ── Rallye ────────────────────────────────────────────────────────────
const FIN_VIREMENT = new Date('2027-03-13T00:00:00+01:00');
const STATUTS = { en_attente: 'En attente', paye: 'Payé', annule: 'Annulé' };
const PARCOURS = { '1km': '1 km', '3.7km': '3,7 km', '5.4km': '5,4 km', indecis: 'Pas décidé' };
const rallye = { inscriptions: [], filtre: 'tous' };

async function appelerRallye(body) {
  const { data, error } = await sb.functions.invoke('rallye-admin', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch (_e) { /* corps illisible */ }
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

async function chargerRallye() {
  $('rallyeListe').replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  try {
    const data = await appelerRallye({ action: 'list' });
    rallye.inscriptions = data.inscriptions || [];
    afficherRallye();
  } catch (e) {
    $('rallyeListe').replaceChildren(el('p', 'adm-erreur', e.message));
  }
}

function stat(label, valeur, sous) {
  const d = el('div', 'adm-stat');
  d.append(el('span', 'adm-stat-label', label), el('strong', 'adm-stat-valeur', String(valeur)));
  if (sous) d.append(el('span', 'adm-aide', sous));
  return d;
}

function afficherRallye() {
  const ins = rallye.inscriptions;
  const payees = ins.filter((i) => i.statut === 'paye');
  const attente = ins.filter((i) => i.statut === 'en_attente');
  const actives = ins.filter((i) => i.statut !== 'annule');
  const chiensPayes = payees.reduce((n, i) => n + (i.nb_chiens || 0), 0);
  const encaisse = payees.reduce((n, i) => n + Number(i.montant_chf || 0), 0);
  const aRecevoir = attente.reduce((n, i) => n + Number(i.montant_chf || 0), 0);
  // Facture en retard : échéance (14 jours, au plus tard le 12 mars) passée
  // et paiement pas encore reçu. Sans échéance connue : celle du 12 mars.
  const auj = new Date().toISOString().slice(0, 10);
  const aControler = (i) => i.statut === 'en_attente' && (i.echeance ? i.echeance < auj : new Date() >= FIN_VIREMENT);

  $('rallyeStats').replaceChildren(
    stat('Inscriptions payées', payees.length),
    stat('Chiens payés', chiensPayes),
    stat('Encaissé', chf(encaisse)),
    stat('En attente', attente.length, attente.length ? `${chf(aRecevoir)} à recevoir` : null),
  );

  // Bandeaux « Besoin d'espace » souhaités (indicatif, pour le stock).
  const bandeaux = actives.flatMap((i) => i.rallye_chiens || []).filter((c) => c.bandeau).length;
  const r = $('rallyeRubans');
  r.replaceChildren();
  const s = el('span', 'adm-ruban');
  s.append(el('span', 'adm-point adm-point-jaune'), document.createTextNode(`Bandeaux « Besoin d'espace » souhaités : ${bandeaux}`));
  r.append(s, el('span', 'adm-aide', 'Indicatif, hors inscriptions annulées. Consigne de 10 CHF en espèces à l\'accueil.'));

  const nbCtrl = ins.filter(aControler).length;
  montrer('rallyeAlerte', nbCtrl > 0);
  if (nbCtrl) $('rallyeAlerte').textContent = `${nbCtrl} facture${nbCtrl > 1 ? 's' : ''} en retard (échéance passée, pas encore payée${nbCtrl > 1 ? 's' : ''}). Contrôle le compte PostFinance et la colonne « Payé le » du fichier.`;

  document.querySelectorAll('#ongletRallye .adm-filtre').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtre === rallye.filtre)));
  const visibles = rallye.filtre === 'tous' ? ins : ins.filter((i) => i.statut === rallye.filtre);
  const liste = $('rallyeListe');
  liste.replaceChildren();
  if (!visibles.length) {
    liste.append(el('p', 'adm-carte adm-aide', `Aucune inscription${rallye.filtre !== 'tous' ? ' avec ce statut' : ''}.`));
    return;
  }
  visibles.forEach((i) => {
    const c = el('div', `adm-carte adm-inscription${aControler(i) ? ' adm-rouge' : ''}`);
    const tete = el('div', 'adm-tete');
    const qui = el('div');
    const nom = el('strong', null, `${i.prenom} ${i.nom}`);
    qui.append(nom, el('span', 'adm-aide', ` n° ${i.numero}`), el('div', 'adm-aide', [i.telephone, i.email, `${i.npa || ''} ${i.localite || ''}`.trim()].filter(Boolean).join(' · ')));
    const etat = el('div', 'adm-droite');
    etat.append(el('span', `adm-statut adm-statut-${i.statut}`, STATUTS[i.statut] || i.statut), el('div', 'adm-aide', `Inscrit le ${fmtDate(i.created_at)}`));
    tete.append(qui, etat);
    c.append(tete);

    const infos = [`${i.nb_chiens} chien${i.nb_chiens > 1 ? 's' : ''}`, chf(i.montant_chf)];
    if (i.facture_numero) infos.push(`Facture ${i.facture_numero}${i.echeance ? `, échéance ${fmtDate(i.echeance)}` : ''}`);
    else if (i.moyen_paiement === 'twint') infos.push('TWINT');
    if (i.paye_le) infos.push(`Payé le ${fmtDate(i.paye_le)}`);
    if (i.parcours_prevu) infos.push(`Parcours : ${PARCOURS[i.parcours_prevu] || i.parcours_prevu}`);
    c.append(el('p', 'adm-infos', infos.join(' · ')));

    const chiens = el('div', 'adm-chiens');
    (i.rallye_chiens || []).forEach((ch) => {
      const s = el('span', 'adm-chien');
      if (ch.bandeau) s.append(el('span', 'adm-point adm-point-jaune'));
      s.append(document.createTextNode(`${ch.nom}${ch.race ? ` (${ch.race})` : ''}${ch.bandeau ? ' · bandeau' : ''}`));
      chiens.append(s);
    });
    c.append(chiens);
    if (i.note_admin) c.append(el('p', 'adm-aide', i.note_admin));

    if (i.moyen_paiement === 'virement' && i.statut === 'en_attente') {
      const b = el('button', 'adm-btn adm-btn-vert', 'Paiement reçu');
      b.type = 'button';
      b.addEventListener('click', async () => {
        const ok = window.confirm(`Confirmer le paiement de ${i.prenom} ${i.nom} (${chf(i.montant_chf)}${i.facture_numero ? `, facture ${i.facture_numero}` : ''}) ?\n\nL'inscription passe en payée et un email de confirmation part tout de suite. Pense aussi à remplir « Payé le » dans le fichier.`);
        if (!ok) return;
        b.disabled = true;
        b.textContent = 'Envoi…';
        try {
          await appelerRallye({ action: 'virement_recu', id: i.id });
          message(`Paiement de ${i.prenom} ${i.nom} enregistré, confirmation envoyée.`, 'ok');
          await chargerRallye();
        } catch (e) {
          message(e.message, 'erreur');
          b.disabled = false;
          b.textContent = 'Paiement reçu';
        }
      });
      c.append(b);
    }
    liste.append(c);
  });
}

document.querySelectorAll('#ongletRallye .adm-filtre').forEach((b) => b.addEventListener('click', () => { rallye.filtre = b.dataset.filtre; afficherRallye(); }));
$('rallyeActualiser').addEventListener('click', chargerRallye);

function toCsv(rows) {
  if (!rows.length) return '';
  const entetes = Object.keys(rows[0]);
  const cellule = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // pas de formule dans le tableur
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [entetes.join(';'), ...rows.map((r) => entetes.map((h) => cellule(r[h])).join(';'))].join('\r\n');
}

$('rallyeCsv').addEventListener('click', () => {
  const actives = rallye.inscriptions.filter((i) => i.statut !== 'annule');
  const rows = [...actives]
    .sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'))
    .flatMap((i) => (i.rallye_chiens || []).map((c) => ({
      'N°': i.numero, Nom: i.nom, Prénom: i.prenom, Téléphone: i.telephone,
      Chien: c.nom, Race: c.race || '', Bandeau: c.bandeau ? 'Oui' : '', Facture: i.facture_numero || '',
      Statut: STATUTS[i.statut] || i.statut, Paiement: i.moyen_paiement === 'twint' ? 'TWINT' : 'Facture QR',
      'Montant inscription': Number(i.montant_chf), Parcours: PARCOURS[i.parcours_prevu] || '',
    })));
  const csv = toCsv(rows);
  if (!csv) { message('Aucune inscription à exporter.', 'info'); return; }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = el('a');
  a.href = url;
  a.download = `rallye-2027-liste-accueil-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

// ── Soirées ───────────────────────────────────────────────────────────
// Lecture et écriture directes (règles d'accès admin sur digital_products,
// webinar_access, user_purchases et le bucket digital-products), envois par
// soiree-emails. Même fonctionnement que l'onglet Soirées de l'app.
const soirees = { liste: [], acces: {}, inscrites: {}, ouverte: null };

const fmtDateHeure = (iso) => (iso ? new Date(iso).toLocaleString('fr-CH', {
  weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich',
}) : 'sans date');
const pad = (n) => String(n).padStart(2, '0');
function versChampDateHeure(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function versChampDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// Fin du replay : fin de journée, la cliente garde tout le dernier jour.
const finDeJournee = (v) => (v ? new Date(`${v}T23:59:59`).toISOString() : null);
const jPlus7 = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setDate(d.getDate() + 7); return versChampDate(d.toISOString()); };

async function chargerSoirees() {
  const zone = $('soireesListe');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  const { data, error } = await sb.from('digital_products').select('*').eq('category', 'soiree')
    .order('event_date', { ascending: true, nullsFirst: true });
  if (error) { zone.replaceChildren(el('p', 'adm-erreur', error.message)); return; }
  soirees.liste = data || [];
  const ids = soirees.liste.map((x) => x.id);
  soirees.acces = {}; soirees.inscrites = {};
  if (ids.length) {
    const [{ data: acc }, { data: achats }] = await Promise.all([
      sb.from('webinar_access').select('*').in('product_id', ids),
      sb.from('user_purchases').select('product_id').eq('status', 'paid').in('product_id', ids),
    ]);
    (acc || []).forEach((a) => { soirees.acces[a.product_id] = a; });
    (achats || []).forEach((a) => { soirees.inscrites[a.product_id] = (soirees.inscrites[a.product_id] || 0) + 1; });
  }
  afficherSoirees();
}

function puce(texte, genre) { return el('span', `adm-statut adm-puce-${genre}`, texte); }

function afficherSoirees() {
  const zone = $('soireesListe');
  zone.replaceChildren();
  // Nouvelle soirée : créée en brouillon, à publier ensuite dans « Modifier ».
  const bNouv = el('button', 'adm-btn', soirees.creation ? 'Fermer' : 'Nouvelle soirée'); bNouv.type = 'button';
  bNouv.addEventListener('click', () => { soirees.creation = !soirees.creation; afficherSoirees(); });
  zone.append(bNouv);
  if (soirees.creation) zone.append(formulaireNouvelleSoiree());
  // À venir d'abord (la plus proche en tête), puis les passées, la plus récente en tête.
  const maintenant = Date.now();
  const avenir = soirees.liste.filter((x) => !x.event_date || new Date(x.event_date).getTime() > maintenant - 12 * 3600 * 1000);
  const passees = soirees.liste.filter((x) => !avenir.includes(x)).reverse();
  [['À venir', avenir], ['Passées', passees]].forEach(([titre, liste]) => {
    if (!liste.length) return;
    zone.append(el('h2', 'adm-sous-titre', titre));
    liste.forEach((x) => zone.append(carteSoiree(x)));
  });
}

function carteSoiree(x) {
  const a = soirees.acces[x.id] || {};
  const n = soirees.inscrites[x.id] || 0;
  const c = el('div', 'adm-carte adm-soiree');
  const tete = el('div', 'adm-tete');
  const qui = el('div');
  qui.append(el('strong', 'adm-soiree-titre', x.title), el('div', 'adm-aide', fmtDateHeure(x.event_date)));
  const puces = el('div', 'adm-puces');
  puces.append(puce(`${n} inscrite${n > 1 ? 's' : ''}`, 'neutre'));
  if (x.event_cancelled) puces.append(puce('Annulée', 'rouge'));
  else puces.append(puce(x.is_published ? 'Publiée' : 'Brouillon', x.is_published ? 'vert' : 'ambre'));
  puces.append(puce(a.zoom_url ? 'Zoom ✓' : 'Zoom manquant', a.zoom_url ? 'vert' : 'rouge'));
  puces.append(puce(x.file_path ? 'Fiche récap ✓' : 'Fiche récap manquante', x.file_path ? 'vert' : 'ambre'));
  if (a.replay_url) {
    const fin = a.replay_expires_at && new Date(a.replay_expires_at);
    puces.append(puce(fin && fin < new Date() ? 'Replay terminé' : `Replay ✓${fin ? ` jusqu'au ${fin.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' })}` : ''}`, fin && fin < new Date() ? 'neutre' : 'vert'));
  }
  tete.append(qui);
  c.append(tete, puces);

  const actions = el('div', 'adm-actions adm-actions-soiree');
  const bModif = el('button', 'adm-btn', soirees.ouverte === x.id ? 'Fermer' : 'Modifier'); bModif.type = 'button';
  bModif.addEventListener('click', () => { soirees.ouverte = soirees.ouverte === x.id ? null : x.id; afficherSoirees(); });
  const bInscr = el('button', 'adm-btn adm-btn-clair', 'Inscrites'); bInscr.type = 'button';
  const bFiche = el('button', 'adm-btn adm-btn-clair', 'Envoyer la fiche récap'); bFiche.type = 'button';
  const bReplay = el('button', 'adm-btn adm-btn-clair', 'Envoyer le replay'); bReplay.type = 'button';
  actions.append(bModif, bInscr, bFiche, bReplay);
  // Suppression réservée aux brouillons, comme dans l'admin de l'app : une
  // soirée publiée se dépublie d'abord (« Modifier », décocher « Publiée »).
  if (!x.is_published) {
    const bSuppr = el('button', 'adm-btn adm-btn-clair adm-btn-danger', 'Supprimer'); bSuppr.type = 'button';
    bSuppr.addEventListener('click', () => supprimerSoiree(x, bSuppr));
    actions.append(bSuppr);
  }
  c.append(actions);
  const retour = el('p', 'adm-ligne'); retour.hidden = true; c.append(retour);
  const dire = (texte, ok) => { retour.textContent = texte; retour.className = `adm-ligne ${ok ? 'adm-ok' : 'adm-ko'}`; retour.hidden = false; };

  bFiche.addEventListener('click', () => envoyerSoiree(x, 'lendemain', bFiche, dire));
  bReplay.addEventListener('click', () => {
    if (!a.replay_url) { dire('Renseigne d\'abord le lien du replay dans « Modifier ».', false); return; }
    envoyerSoiree(x, 'replay', bReplay, dire);
  });
  const zoneInscr = el('div', 'adm-inscrites'); zoneInscr.hidden = true; c.append(zoneInscr);
  bInscr.addEventListener('click', () => basculerInscrites(x, zoneInscr));

  if (soirees.ouverte === x.id) c.append(formulaireSoiree(x, a));
  return c;
}

async function envoyerSoiree(x, action, bouton, dire) {
  const n = soirees.inscrites[x.id] || 0;
  const quoi = action === 'replay' ? 'le lien personnel du replay' : 'la fiche récap (et le replay s\'il est prêt)';
  if (!window.confirm(`Envoyer ${quoi} de « ${x.title} » aux ${n} inscrite(s) ?\n\nCelles qui l'ont déjà reçu ne le recevront pas deux fois.`)) return;
  bouton.disabled = true;
  try {
    const { data, error } = await sb.functions.invoke('soiree-emails', { body: { action, product_id: x.id } });
    if (error) throw error;
    if (data && data.error) throw new Error(data.error);
    if (data.sent > 0) dire(`Envoyé à ${data.sent} inscrite(s)${action === 'lendemain' && data.replay === 'pret' ? ', avec le replay' : ''}.`, true);
    else if (action === 'replay' || data.dejaTous) dire('Personne de nouveau à prévenir : toutes l\'ont déjà reçu.', true);
    else dire(`Rien envoyé : ${data.raison || 'raison inconnue'}.`, false);
  } catch (e) {
    dire(`Envoi impossible : ${e.message}`, false);
  } finally {
    bouton.disabled = false;
  }
}

async function basculerInscrites(x, zone) {
  if (!zone.hidden) { zone.hidden = true; return; }
  zone.hidden = false;
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  const { data, error } = await sb.from('user_purchases')
    .select('paid_at, amount_chf, guest_email, profile:profiles(full_name, email)')
    .eq('product_id', x.id).eq('status', 'paid').order('paid_at', { ascending: true });
  if (error) { zone.replaceChildren(el('p', 'adm-erreur', error.message)); return; }
  const lignes = (data || []).map((p) => ({
    Nom: (p.profile && p.profile.full_name) || '',
    Email: (p.profile && p.profile.email) || p.guest_email || '',
    'Payé le': p.paid_at ? new Date(p.paid_at).toLocaleDateString('fr-CH') : '',
    'Montant CHF': p.amount_chf != null ? Number(p.amount_chf).toFixed(2) : '',
  }));
  zone.replaceChildren();
  if (!lignes.length) { zone.append(el('p', 'adm-aide', 'Aucune inscrite payée.')); return; }
  const ul = el('ul', 'adm-liste-inscrites');
  lignes.forEach((l) => ul.append(el('li', null, `${l.Nom ? `${l.Nom} · ` : ''}${l.Email} · ${l['Payé le']}`)));
  const b = el('button', 'adm-btn adm-btn-clair', 'Télécharger la liste (CSV)'); b.type = 'button';
  b.addEventListener('click', () => telechargerCsv(lignes, `inscrites-${x.slug}-${new Date().toISOString().slice(0, 10)}.csv`));
  zone.append(ul, b);
}

function telechargerCsv(rows, nom) {
  const csv = toCsv(rows);
  if (!csv) return;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = el('a'); a.href = url; a.download = nom;
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function champ(etiquette, input, aide) {
  const l = el('label', 'adm-champ');
  l.append(el('span', 'adm-champ-nom', etiquette), input);
  if (aide) l.append(el('span', 'adm-aide', aide));
  return l;
}
function entree(type, valeur, attrs = {}) {
  const i = document.createElement('input');
  i.type = type; i.value = valeur || '';
  Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v));
  return i;
}

const slugifier = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

// Création d'une soirée (digital_products, category 'soiree'), en brouillon.
// Même contenu que l'admin de l'app. Le calendrier de la page Soirées est
// écrit en HTML : une nouvelle soirée n'y apparaît qu'une fois sa ligne
// ajoutée (avec l'identifiant affiché ici).
function formulaireNouvelleSoiree() {
  const f = el('form', 'adm-form adm-carte');
  const titre = entree('text', '', { maxlength: '120', placeholder: 'La réactivité en balade' });
  const sous = entree('text', '', { maxlength: '200', placeholder: 'Une phrase qui résume la soirée' });
  const date = entree('datetime-local', '');
  const prix = entree('number', '20', { min: '1', step: '0.5' });
  const places = entree('number', '20', { min: '1', step: '1' });
  const desc = document.createElement('textarea'); desc.rows = 6; desc.className = 'adm-textarea';
  desc.placeholder = 'Une soirée en visio pour…\n\nAu programme :\n• …\n• …';
  const err = el('p', 'adm-erreur'); err.hidden = true;
  const ok = el('button', 'adm-btn', 'Créer la soirée (brouillon)'); ok.type = 'submit';
  f.append(
    el('strong', null, 'Nouvelle soirée'),
    champ('Titre', titre), champ('Sous-titre', sous), champ('Date et heure', date, 'Les soirées ont lieu de 20h00 à 21h30.'),
    champ('Prix (CHF)', prix), champ('Places', places, '20 au maximum par soirée, sans minimum.'),
    champ('Programme', desc, 'Repris sur la page Soirées quand on y ajoute la soirée. Lien Zoom, replay et fiche récap se règlent ensuite dans « Modifier ».'),
    el('p', 'adm-aide', 'La soirée est créée en brouillon. Pour qu\'elle s\'affiche sur la page Soirées du site, il faut aussi ajouter sa ligne au calendrier : demande-le à Claude avec l\'identifiant qui s\'affichera.'),
    err, ok,
  );
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const t = titre.value.trim();
    if (!t || !date.value) { err.textContent = 'Il faut au moins un titre et une date.'; err.hidden = false; return; }
    const d = new Date(date.value);
    const slug = `soiree-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${slugifier(t)}`;
    ok.disabled = true; ok.textContent = 'Création…';
    try {
      const { error } = await sb.from('digital_products').insert({
        slug, title: t, subtitle: sous.value.trim() || null, description: sous.value.trim() || t,
        long_description: desc.value.trim() || null, event_date: d.toISOString(), event_duration_min: 90,
        price_chf: Number(prix.value) || 20, capacity: Number(places.value) || 20,
        category: 'soiree', is_published: false, event_cancelled: false,
      });
      if (error) throw error;
      soirees.creation = false;
      message(`Soirée « ${t} » créée en brouillon. Identifiant : ${slug}.`, 'ok');
      await chargerSoirees();
    } catch (e2) {
      err.textContent = /duplicate|unique/i.test(e2.message) ? 'Une soirée avec ce titre existe déjà ce mois-là.' : `Création impossible : ${e2.message}`;
      err.hidden = false; ok.disabled = false; ok.textContent = 'Créer la soirée (brouillon)';
    }
  });
  return f;
}

// Suppression d'un brouillon. Les inscriptions partent d'abord
// (user_purchases.product_id en ON DELETE RESTRICT) ; webinar_access et
// soiree_emails_sent suivent en cascade. Le PDF reste dans le stockage.
async function supprimerSoiree(x, bouton) {
  const { count, error } = await sb.from('user_purchases').select('id', { count: 'exact', head: true }).eq('product_id', x.id);
  if (error) { message(`Impossible de compter les inscriptions : ${error.message}`, 'erreur'); return; }
  const detail = count > 0
    ? `\n\nATTENTION : ${count} inscription${count > 1 ? 's' : ''} seront supprimées avec elle, définitivement.`
    : '\n\nAucune inscription rattachée.';
  if (!window.confirm(`Supprimer définitivement la soirée « ${x.title} » ?${detail}`)) return;
  if (count > 0) {
    const saisi = window.prompt(`Pour confirmer, retape le titre exact de la soirée :\n\n${x.title}`);
    if (saisi === null) return;
    if (saisi.trim() !== x.title.trim()) { message('Titre incorrect : la soirée n\'a pas été supprimée.', 'erreur'); return; }
  }
  bouton.disabled = true;
  try {
    if (count > 0) {
      const { error: e1 } = await sb.from('user_purchases').delete().eq('product_id', x.id);
      if (e1) throw e1;
    }
    const { error: e2 } = await sb.from('digital_products').delete().eq('id', x.id);
    if (e2) throw e2;
    message(`Soirée « ${x.title} » supprimée.`, 'ok');
    await chargerSoirees();
  } catch (e3) {
    message(`Suppression impossible : ${e3.message}`, 'erreur');
    bouton.disabled = false;
  }
}

function formulaireSoiree(x, a) {
  const f = el('form', 'adm-form');
  const date = entree('datetime-local', versChampDateHeure(x.event_date));
  const zoom = entree('url', a.zoom_url, { placeholder: 'https://us06web.zoom.us/j/…' });
  const replay = entree('url', a.replay_url, { placeholder: 'https://youtu.be/… (vidéo non répertoriée)' });
  const code = entree('text', a.replay_code, { placeholder: 'seulement pour un replay Zoom' });
  const fin = entree('date', versChampDate(a.replay_expires_at) || jPlus7(x.event_date));
  const publiee = entree('checkbox'); publiee.checked = !!x.is_published;
  const annulee = entree('checkbox'); annulee.checked = !!x.event_cancelled;
  const pdf = entree('file', '', { accept: 'application/pdf,.pdf' });
  let cheminPdf = x.file_path || null;
  const etatPdf = el('span', 'adm-aide', cheminPdf ? 'Une fiche récap est déposée. En choisir une autre la remplace.' : 'Aucune fiche récap déposée.');
  pdf.addEventListener('change', async () => {
    const fichier = pdf.files && pdf.files[0];
    if (!fichier) return;
    etatPdf.textContent = 'Envoi du PDF…';
    try {
      const contenu = new Blob([await fichier.arrayBuffer()], { type: 'application/pdf' });
      const chemin = `soirees/${x.slug}-support-${Date.now()}.pdf`;
      const { error } = await sb.storage.from('digital-products').upload(chemin, contenu, { upsert: true, contentType: 'application/pdf' });
      if (error) throw error;
      cheminPdf = chemin;
      etatPdf.textContent = 'PDF déposé. Pense à enregistrer.';
    } catch (e) {
      etatPdf.textContent = `Envoi impossible : ${e.message}. Si le fichier vient de Drive, télécharge-le d'abord sur le téléphone.`;
    }
  });

  const cases = el('div', 'adm-cases');
  const c1 = el('label', 'adm-case'); c1.append(publiee, document.createTextNode(' Publiée (en vente sur le site)'));
  const c2 = el('label', 'adm-case'); c2.append(annulee, document.createTextNode(' Annulée'));
  cases.append(c1, c2);

  const err = el('p', 'adm-erreur'); err.hidden = true;
  const ok = el('button', 'adm-btn', 'Enregistrer'); ok.type = 'submit';
  f.append(
    champ('Date et heure', date),
    champ('Lien Zoom de la soirée', zoom),
    champ('Lien du replay', replay, 'Colle le lien YouTube de la vidéo non répertoriée. Les inscrites reçoivent un lien personnel vers caniplus.ch/replay.'),
    champ('Code d\'accès du replay', code, 'Uniquement si le replay est un lien Zoom protégé.'),
    champ('Fin du replay', fin, 'Le replay reste visible jusqu\'à ce jour inclus. Par défaut : 7 jours après la soirée.'),
    champ('Fiche récap (PDF)', pdf, null), etatPdf, cases, err, ok,
  );
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    ok.disabled = true; ok.textContent = 'Enregistrement…';
    try {
      const { error: e1 } = await sb.from('digital_products').update({
        event_date: date.value ? new Date(date.value).toISOString() : null,
        is_published: publiee.checked,
        event_cancelled: annulee.checked,
        file_path: cheminPdf,
      }).eq('id', x.id);
      if (e1) throw e1;
      const { error: e2 } = await sb.from('webinar_access').upsert({
        product_id: x.id,
        zoom_url: zoom.value.trim() || null,
        replay_url: replay.value.trim() || null,
        replay_code: code.value.trim() || null,
        replay_expires_at: finDeJournee(fin.value),
      });
      if (e2) throw e2;
      soirees.ouverte = null;
      message(`« ${x.title} » enregistrée.`, 'ok');
      await chargerSoirees();
    } catch (e3) {
      err.textContent = `Enregistrement impossible : ${e3.message}`;
      err.hidden = false;
      ok.disabled = false; ok.textContent = 'Enregistrer';
    }
  });
  return f;
}

// ── Adhésions ─────────────────────────────────────────────────────────
// Passent par validate-adhesion (via admin-auth-proxy, comme l'app) : la
// validation crée le compte et envoie le lien d'activation.
const STATUTS_ADH = { en_attente: 'En attente', validee: 'Validée', refusee: 'Refusée' };

async function appelerAdhesion(action, payload = null) {
  const { data, error } = await sb.functions.invoke('admin-auth-proxy', { body: { target: 'validate-adhesion', action, payload } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch (_e) { /* corps illisible */ }
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

async function chargerAdhesions() {
  const zone = $('adhesionsListe');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  try {
    const data = await appelerAdhesion('list');
    const liste = (data.adhesions || []).sort((a, b) => (a.statut === 'en_attente' ? 0 : 1) - (b.statut === 'en_attente' ? 0 : 1));
    // Factures 2027 déjà faites (fichier des réinscriptions), pour les demandes
    // en attente. En cas d'échec : verifie=false, la case reste cochée.
    let verif = { verifie: true, resultats: {} };
    if (liste.some((a) => a.statut === 'en_attente')) {
      zone.replaceChildren(el('p', 'adm-aide', 'Vérification des factures 2027 déjà envoyées…'));
      try { verif = await appelerAdhesion('get_facture_existante'); } catch (e) { verif = { verifie: false, erreur: e.message }; }
    }
    zone.replaceChildren();
    if (!liste.length) { zone.append(el('p', 'adm-carte adm-aide', 'Aucune demande d\'adhésion.')); return; }
    liste.forEach((a) => zone.append(carteAdhesion(a, verif)));
  } catch (e) {
    zone.replaceChildren(el('p', 'adm-erreur', e.message));
  }
}

// Badge et case « Ne pas envoyer de facture » d'une demande en attente.
// Règle (02.12.2026) : un membre déjà facturé pour 2027 ne reçoit jamais de
// deuxième facture automatiquement. Case cochée d'office s'il a une facture,
// ou si le fichier n'a pas pu être vérifié.
function blocFacture(a, verif) {
  const bloc = el('div', 'adm-facture-existante');
  const coche = el('input'); coche.type = 'checkbox';
  const r = verif && verif.verifie ? (verif.resultats || {})[a.id] : null;
  const infos = el('div', 'adm-puces');
  if (!verif || !verif.verifie) {
    coche.checked = true;
    bloc.append(el('p', 'adm-ligne adm-ko', 'Vérification impossible, contrôle à faire à la main.'));
  } else if (r && r.facture) {
    coche.checked = true;
    infos.append(puce(`Déjà facturé : ${r.facture}${r.statut ? ` (${r.statut})` : ''}`, r.statut === 'Payé' ? 'vert' : 'ambre'));
    if (r.par === 'nom') infos.append(puce(`Reconnu par le nom : ${r.nom || ''}`, 'neutre'));
    bloc.append(infos);
  } else if (r && r.ligneMembre) {
    coche.checked = true;
    infos.append(puce(`Déjà dans le fichier (ligne ${r.ligneMembre}), facture à vérifier`, 'ambre'));
    bloc.append(infos);
  } else {
    coche.checked = false;
  }
  const lab = el('label', 'adm-case'); lab.append(coche, document.createTextNode(' Ne pas envoyer de facture'));
  bloc.append(lab);
  return { bloc, coche };
}

function carteAdhesion(a, verif) {
  const c = el('div', `adm-carte adm-adhesion${a.statut === 'en_attente' ? ' adm-a-traiter' : ''}`);
  const tete = el('div', 'adm-tete');
  const qui = el('div');
  qui.append(el('strong', null, `${a.prenom} ${a.nom}`),
    el('div', 'adm-aide', [a.email, a.telephone, a.npa_localite].filter(Boolean).join(' · ')));
  const etat = el('div', 'adm-droite');
  etat.append(puce(STATUTS_ADH[a.statut] || a.statut, a.statut === 'en_attente' ? 'ambre' : a.statut === 'validee' ? 'vert' : 'neutre'),
    el('div', 'adm-aide', `Reçue le ${fmtDate(a.created_at)}`));
  tete.append(qui, etat);
  c.append(tete);
  const chiens = el('div', 'adm-chiens');
  (a.adhesion_chiens || []).forEach((ch) => chiens.append(el('span', 'adm-chien',
    `${ch.nom}${ch.race ? ` (${ch.race})` : ''}${ch.vaccins_a_jour === false ? ' · vaccins pas à jour' : ''}`)));
  c.append(chiens);
  if (a.motif_refus) c.append(el('p', 'adm-aide', `Motif du refus : ${a.motif_refus}`));

  const actions = el('div', 'adm-actions adm-actions-soiree');
  const retour = el('p', 'adm-ligne'); retour.hidden = true;
  const dire = (t, ok) => { retour.textContent = t; retour.className = `adm-ligne ${ok ? 'adm-ok' : 'adm-ko'}`; retour.hidden = false; };
  if (a.attestation_rc_path) {
    const b = el('button', 'adm-btn adm-btn-clair', 'Voir l\'attestation RC'); b.type = 'button';
    b.addEventListener('click', async () => {
      const fenetre = window.open('', '_blank');
      try {
        const d = await appelerAdhesion('detail', { adhesion_id: a.id });
        if (d.attestation_url && fenetre) fenetre.location = d.attestation_url;
        else { if (fenetre) fenetre.close(); dire('Attestation introuvable.', false); }
      } catch (e) { if (fenetre) fenetre.close(); dire(e.message, false); }
    });
    actions.append(b);
  }
  let facture = null;
  if (a.statut === 'en_attente') {
    facture = blocFacture(a, verif);
    c.append(facture.bloc);
    const v = el('button', 'adm-btn adm-btn-vert', 'Valider'); v.type = 'button';
    const r = el('button', 'adm-btn adm-btn-clair', 'Refuser'); r.type = 'button';
    v.addEventListener('click', async () => {
      const sansFacture = facture.coche.checked;
      if (!window.confirm(`Valider l'adhésion de ${a.prenom} ${a.nom} ?\n\nSon compte est créé et un email de bienvenue part avec son lien d'activation.\n\n${sansFacture
        ? 'Aucune facture : ni nouvelle ligne ni numéro dans le fichier.'
        : 'Une facture 2027 part avec le numéro suivant du fichier.'}`)) return;
      v.disabled = true;
      try {
        const res = await appelerAdhesion('validate', { adhesion_id: a.id, valide_par: 'Tiffany', sans_facture: sansFacture });
        if (res.sans_facture) {
          const k = res.compte || {};
          const note = k.ok && (k.statut === 'note' || k.statut === 'deja_note')
            ? ` Noté « Compte site créé » sur sa ligne (${k.ligne}).`
            : k.ok && k.statut === 'pas_de_ligne' ? ' Pas de ligne trouvée dans le fichier pour noter le compte.'
              : ' Note « Compte site créé » non écrite dans le fichier.';
          message(`Adhésion de ${a.prenom} ${a.nom} validée, email envoyé. Aucune facture envoyée (déjà facturé).${note}`, 'ok');
          chargerAdhesions();
          return;
        }
        const f = res.sheet || {};
        const fichier = f.ok && f.statut === 'ajoute'
          ? ` Ajoutée au fichier des réinscriptions 2027 : facture ${f.facture}, ${chf(f.montant)}, échéance le ${f.echeance}.`
          : f.ok && f.statut === 'doublon'
            ? ` Déjà dans le fichier${f.facture ? ` (facture ${f.facture})` : ''}, aucune facture envoyée.`
            : ' Ajout au fichier des réinscriptions impossible, à faire à la main.';
        const fa = res.facture || {};
        const factureTxt = fa.envoyee
          ? (fa.destinataire === 'info'
            ? ` Facture ${fa.numero} envoyée à info@caniplus.ch, à imprimer et poster.`
            : ` Facture ${fa.numero} envoyée par mail (copie à info@caniplus.ch).`)
          : fa.raison === 'doublon'
            ? ''
            : fa.raison === 'numero_introuvable'
              ? ' Facture non envoyée, numéro introuvable : à faire à la main.'
              : ` Facture ${fa.numero || ''} non envoyée : à faire à la main.`;
        message(`Adhésion de ${a.prenom} ${a.nom} validée, email envoyé.${fichier}${factureTxt}`, f.ok && (fa.envoyee || f.statut === 'doublon') ? 'ok' : 'erreur');
        chargerAdhesions();
      } catch (e) { dire(e.message, false); v.disabled = false; }
    });
    r.addEventListener('click', async () => {
      const motif = window.prompt(`Refuser l'adhésion de ${a.prenom} ${a.nom}.\n\nMotif (facultatif, il figure dans l'email envoyé) :`, '');
      if (motif === null) return;
      r.disabled = true;
      try {
        await appelerAdhesion('refuse', { adhesion_id: a.id, motif: motif.trim() || null, valide_par: 'Tiffany' });
        message(`Adhésion de ${a.prenom} ${a.nom} refusée, email envoyé.`, 'ok');
        chargerAdhesions();
      } catch (e) { dire(e.message, false); r.disabled = false; }
    });
    actions.append(v, r);
  }
  c.append(actions, retour);
  return c;
}

// ── Cours privés ──────────────────────────────────────────────────────
// Mêmes actions que l'onglet Demandes de l'app, via admin-auth-proxy :
// list_requests, update_request, update_request_duration, reject_request,
// mark_pcr_cash_paid, archive_request, et refund-coaching-request pour un
// cours payé en ligne. L'email de confirmation à quelqu'un sans compte part
// d'un déclencheur en base au passage à « confirmé » (notify-guest-confirmed).
// Un refus ou un déplacement n'envoie rien à quelqu'un sans compte : Tiffany
// le prévient sur WhatsApp, le bouton est sur la carte.
const cours = { liste: [], filtre: 'attente' };
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

async function appelerCours(action, payload = null, target = 'admin-query') {
  const { data, error } = await sb.functions.invoke('admin-auth-proxy', { body: { target, action, payload } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch (_e) { /* corps illisible */ }
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const enMinutes = (t) => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };
const finCreneau = (debut, minutes) => { const t = enMinutes(debut) + Number(minutes || 0); return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; };
function fmtCreneau(s) {
  if (!s || !s.date) return '';
  const d = new Date(`${s.date}T00:00:00`);
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()} · ${s.start || ''}${s.end ? `–${s.end}` : ''}`;
}
function lienWhatsApp(brut) {
  const n = String(brut || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
  if (!n) return null;
  return `https://wa.me/${n.startsWith('41') ? n : n.startsWith('0') ? `41${n.slice(1)}` : n}`;
}
const estPaye = (r) => r.payment_status === 'paid' || r.payment_status === 'cash_paid';
const estPasse = (r) => r.status === 'confirmed' && r.chosen_slot && r.chosen_slot.date && r.chosen_slot.date < aujourdhui();
function rangCours(r) {
  if (r.status === 'pending') return 'attente';
  if (r.status === 'confirmed') return estPasse(r) ? 'passes' : 'avenir';
  return 'clos';
}

async function chargerCours() {
  const zone = $('coursListe');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  try {
    const data = await appelerCours('list_requests');
    cours.liste = data.requests || [];
    afficherCours();
  } catch (e) {
    zone.replaceChildren(el('p', 'adm-erreur', e.message));
  }
}

function afficherCours() {
  const zone = $('coursListe');
  const compte = { attente: 0, avenir: 0, passes: 0, clos: 0 };
  cours.liste.forEach((r) => { compte[rangCours(r)] += 1; });
  document.querySelectorAll('#ongletCours .adm-filtre').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.filtre === cours.filtre));
    const base = b.dataset.base || b.textContent; b.dataset.base = base;
    b.textContent = compte[b.dataset.filtre] ? `${base} (${compte[b.dataset.filtre]})` : base;
  });
  let liste = cours.liste.filter((r) => rangCours(r) === cours.filtre);
  const date = (r) => (r.chosen_slot && r.chosen_slot.date) || '';
  if (cours.filtre === 'avenir') liste = liste.sort((a, b) => date(a).localeCompare(date(b)));
  if (cours.filtre === 'passes') liste = liste.sort((a, b) => date(b).localeCompare(date(a)));
  zone.replaceChildren();
  if (!liste.length) {
    const vide = { attente: 'Aucune demande en attente.', avenir: 'Aucun cours à venir.', passes: 'Aucun cours passé.', clos: 'Rien ici.' };
    zone.append(el('p', 'adm-carte adm-aide', vide[cours.filtre]));
    return;
  }
  liste.forEach((r) => zone.append(carteCours(r)));
}
document.querySelectorAll('#ongletCours .adm-filtre').forEach((b) => b.addEventListener('click', () => { cours.filtre = b.dataset.filtre; afficherCours(); }));

function carteCours(r) {
  const p = r.profiles || {};
  const nom = p.full_name || r.guest_name || 'Sans nom';
  const email = p.email || r.guest_email || '';
  const tel = r.guest_phone || '';
  const adresse = r.is_remote ? 'En visio' : [r.street_address || p.street_address, [r.postal_code || p.postal_code, r.city || p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const c = el('div', `adm-carte adm-cours${r.status === 'pending' ? ' adm-a-traiter' : ''}`);

  const tete = el('div', 'adm-tete');
  const qui = el('div');
  qui.append(el('strong', null, nom + (r.dog_name ? ` avec ${r.dog_name}` : '')));
  qui.append(el('div', 'adm-aide', [email, tel].filter(Boolean).join(' · ')));
  if (adresse) qui.append(el('div', 'adm-aide', adresse + (Number(r.travel_extra_chf) > 0 ? ` (déplacement ${chf(r.travel_extra_chf)})` : '')));
  const etat = el('div', 'adm-droite');
  const libelle = { pending: ['En attente', 'ambre'], confirmed: ['Confirmé', 'vert'], rejected: ['Refusée', 'neutre'], cancelled: ['Annulé', 'neutre'] }[r.status] || [r.status, 'neutre'];
  etat.append(puce(libelle[0], libelle[1]), el('div', 'adm-aide', `Reçue le ${fmtDate(r.created_at)}`));
  tete.append(qui, etat);
  c.append(tete);
  if (r.admin_notes) c.append(el('p', 'adm-cours-note', r.admin_notes));

  const retour = el('p', 'adm-ligne'); retour.hidden = true;
  const dire = (t, ok) => { retour.textContent = t; retour.className = `adm-ligne ${ok ? 'adm-ok' : 'adm-ko'}`; retour.hidden = false; };
  const zoneForm = el('div');
  const actions = el('div', 'adm-actions adm-actions-soiree');
  const bouton = (texte, genre = 'adm-btn-clair') => { const b = el('button', `adm-btn ${genre}`, texte); b.type = 'button'; return b; };
  const wa = lienWhatsApp(tel);
  const boutonWa = () => { const a = el('a', 'adm-btn adm-btn-clair', 'WhatsApp'); a.href = wa; a.target = '_blank'; a.rel = 'noopener'; return a; };

  if (r.status === 'pending') {
    const creneaux = el('div', 'adm-creneaux');
    creneaux.append(el('span', 'adm-champ-nom', 'Disponibilités proposées'));
    (r.availability_slots || []).forEach((s) => {
      const ligne = el('div', 'adm-creneau');
      ligne.append(el('span', null, fmtCreneau(s)));
      const ok = bouton('Confirmer', 'adm-btn-plein');
      ok.addEventListener('click', () => ouvrirFormCreneau(zoneForm, r, { date: s.date, start: s.start, min: s.start, max: s.end, mode: 'confirmer' }, dire));
      ligne.append(ok);
      creneaux.append(ligne);
    });
    c.append(creneaux);
    const autre = bouton('Proposer un autre créneau');
    autre.addEventListener('click', () => ouvrirFormCreneau(zoneForm, r, { date: '', start: '10:00', mode: 'proposer' }, dire));
    const refus = bouton('Refuser');
    refus.addEventListener('click', async () => {
      const msg = window.prompt(r.user_id
        ? `Refuser la demande de ${nom}.\n\nMessage pour la cliente (facultatif) :`
        : `Refuser la demande de ${nom}.\n\nAucun email ne part : préviens-la sur WhatsApp.\nNote pour toi (facultatif) :`, '');
      if (msg === null) return;
      refus.disabled = true;
      try {
        await appelerCours('reject_request', { request_id: r.id, message: msg.trim() || undefined });
        message(`Demande de ${nom} refusée.`, 'ok');
        chargerCours();
      } catch (e) { dire(e.message, false); refus.disabled = false; }
    });
    actions.append(autre);
    if (wa) actions.append(boutonWa());
    actions.append(refus);
  } else if (r.status === 'confirmed') {
    const s = r.chosen_slot || {};
    const ligne = el('p', 'adm-cours-creneau');
    ligne.append(el('strong', null, fmtCreneau(s)));
    c.append(ligne);
    const puces = el('div', 'adm-puces');
    puces.append(puce(chf(r.price_chf), 'neutre'),
      estPaye(r) ? puce(r.payment_status === 'paid' ? 'Payé en ligne' : 'Encaissé', 'vert') : puce('À encaisser', 'ambre'));
    c.append(puces);
    if (!estPaye(r)) {
      const encaisse = bouton('Encaissé', 'adm-btn-vert');
      encaisse.addEventListener('click', async () => {
        if (!window.confirm(`${nom} t'a payé ${chf(r.price_chf)} (espèces ou TWINT) ?`)) return;
        encaisse.disabled = true;
        try {
          await appelerCours('mark_pcr_cash_paid', { request_id: r.id });
          message(`Paiement de ${nom} noté.`, 'ok');
          chargerCours();
        } catch (e) { dire(e.message, false); encaisse.disabled = false; }
      });
      actions.append(encaisse);
    }
    if (!estPasse(r)) {
      const deplacer = bouton('Déplacer');
      const duree = s.start && s.end ? enMinutes(s.end) - enMinutes(s.start) : 90;
      deplacer.addEventListener('click', () => ouvrirFormCreneau(zoneForm, r, { date: s.date, start: s.start, duree, mode: 'deplacer' }, dire));
      actions.append(deplacer);
    }
    if (wa) actions.append(boutonWa());
    if (!estPasse(r)) {
      const annuler = bouton(r.payment_status === 'paid' ? 'Annuler et rembourser' : 'Annuler le cours');
      annuler.addEventListener('click', async () => {
        const rembourse = r.payment_status === 'paid';
        const texte = rembourse
          ? `Annuler le cours de ${nom} ?\n\n${chf(r.price_chf)} lui sont remboursés par Stripe (5 à 10 jours selon sa banque).`
          : `Annuler le cours de ${nom} ?${r.user_id ? '' : '\n\nAucun email ne part : préviens-la sur WhatsApp.'}`;
        if (!window.confirm(texte)) return;
        annuler.disabled = true;
        try {
          if (rembourse) await appelerCours('refund', { request_id: r.id, initiated_by: 'admin' }, 'refund-coaching-request');
          await appelerCours('update_request', { request_id: r.id, status: 'cancelled' });
          if (r.user_id) await appelerCours('cancel_pending_lessons', { user_id: r.user_id });
          message(`Cours de ${nom} annulé${rembourse ? ', remboursement lancé' : ''}.`, 'ok');
          chargerCours();
        } catch (e) { dire(e.message, false); annuler.disabled = false; }
      });
      actions.append(annuler);
    }
  }
  if (r.status !== 'pending' && (r.status !== 'confirmed' || (estPasse(r) && estPaye(r)))) {
    const ranger = bouton('Retirer de la liste');
    ranger.addEventListener('click', async () => {
      if (!window.confirm(`Retirer la demande de ${nom} de la liste ?\n\nElle reste dans la base, elle n'est juste plus affichée.`)) return;
      ranger.disabled = true;
      try {
        await appelerCours('archive_request', { request_id: r.id });
        chargerCours();
      } catch (e) { dire(e.message, false); ranger.disabled = false; }
    });
    actions.append(ranger);
  }
  c.append(actions, zoneForm, retour);
  return c;
}

// Formulaire de créneau : confirmer dans une plage proposée, proposer un autre
// créneau, ou déplacer un cours confirmé. Le prix suit la durée (60 CHF de
// l'heure + déplacement), recalculé côté serveur par update_request_duration.
function ouvrirFormCreneau(zone, r, o, dire) {
  if (zone.firstChild) { zone.replaceChildren(); return; }
  const f = el('form', 'adm-form');
  const date = entree('date', o.date);
  if (o.mode === 'confirmer') date.disabled = true;
  const debut = entree('time', o.start, { step: '900' });
  const duree = document.createElement('select');
  [[60, '1 h'], [90, '1 h 30'], [120, '2 h'], [150, '2 h 30'], [180, '3 h']].forEach(([v, t]) => {
    const opt = el('option', null, t); opt.value = String(v); duree.append(opt);
  });
  duree.value = String([60, 90, 120, 150, 180].includes(o.duree) ? o.duree : 90);
  const prix = el('span', 'adm-aide');
  const majPrix = () => {
    const h = Number(duree.value) / 60;
    const total = Math.round(h * 60 + Number(r.travel_extra_chf || 0));
    let t = `Prix : ${chf(total)}${Number(r.travel_extra_chf) > 0 ? ' (déplacement compris)' : ''}.`;
    if (o.max && debut.value && (enMinutes(debut.value) < enMinutes(o.min) || enMinutes(debut.value) + Number(duree.value) > enMinutes(o.max))) {
      t += ` Attention : ça dépasse la plage proposée (${o.min}–${o.max}).`;
    }
    prix.textContent = t;
  };
  debut.addEventListener('input', majPrix); duree.addEventListener('change', majPrix); majPrix();
  f.append(champ('Date', date), champ('Heure de début', debut), champ('Durée', duree), prix);
  const sansCompte = !r.user_id;
  const avis = {
    confirmer: sansCompte ? 'Un email de confirmation part avec la date, l\'heure et le montant à régler sur place.' : 'La cliente est prévenue par notification.',
    proposer: sansCompte ? 'Le créneau est confirmé et l\'email de confirmation part. Mets-vous d\'accord sur WhatsApp avant.' : 'Le créneau est confirmé et la cliente prévenue par notification.',
    deplacer: sansCompte ? 'Aucun email ne part pour un déplacement : préviens-la sur WhatsApp.' : 'La cliente est prévenue par notification.',
  }[o.mode];
  f.append(el('p', 'adm-aide', avis));
  const ok = el('button', 'adm-btn adm-btn-plein', { confirmer: 'Confirmer ce créneau', proposer: 'Confirmer ce créneau', deplacer: 'Enregistrer le nouveau créneau' }[o.mode]);
  ok.type = 'submit';
  f.append(ok);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!date.value || !debut.value) { dire('Il manque la date ou l\'heure.', false); return; }
    ok.disabled = true;
    const creneau = { date: date.value, start: debut.value, end: finCreneau(debut.value, duree.value) };
    try {
      await appelerCours('update_request', { request_id: r.id, status: 'confirmed', chosen_slot: creneau });
      if (r.user_id) {
        await appelerCours('set_lesson_date', { user_id: r.user_id, lesson_date: new Date(`${creneau.date}T${creneau.start}:00`).toISOString(), lesson_notes: r.admin_notes || null });
      }
      await appelerCours('update_request_duration', { request_id: r.id, duration_hours: Math.round((Number(duree.value) / 60) * 100) / 100 });
      message(`Créneau enregistré : ${fmtCreneau(creneau)}.`, 'ok');
      chargerCours();
    } catch (e) { dire(e.message, false); ok.disabled = false; }
  });
  zone.replaceChildren(f);
}

// ── Contenu (bundles éditoriaux) ──────────────────────────────────────
// Reprend l'onglet Éditorial de l'app (EditorialTab et BundleEditor dans
// src/screens/AdminScreen.jsx), avec les mêmes appels à admin-auth-proxy :
//   editorial-proposals-list (list), editorial-stats (stats),
//   admin-query : trigger_propose_themes, choose_editorial_theme,
//     archive_editorial_bundle (ce dernier absent de l'app, ajouté ici),
//   editorial-bundle-actions : list_scheduled_bundles, count_bundle_sources,
//     trigger_generate_bundle, reroll_proposal, schedule_editorial_bundle,
//     unschedule_editorial_bundle, get_editorial_bundle,
//     update_editorial_bundle_content, validate_editorial_bundle,
//     publish_editorial_bundle,
//   generate-editorial-cover et render-instagram-slides (format plat, sans action).
// Le HTML de l'article n'est jamais inséré dans la page : l'aperçu passe par
// un iframe « sandbox » sans scripts.
const contenu = {
  propositions: [], lot: null, bundles: [], programmes: [], sources: {}, stats: null,
  dates: {}, occupe: null, toutesPubliees: false, ed: null,
};
const appelerContenu = (target, action, payload = null) => appelerCours(action, payload, target);
const STATUTS_BUNDLE = {
  chosen: ['Thème choisi', 'ambre'], drafted: ['Brouillon à relire', 'ambre'], validated: ['Validé', 'vert'],
  scheduled: ['Programmé', 'vert'], published: ['Publié', 'neutre'],
};
const fmtJourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short', timeZone: 'Europe/Zurich' }) : '');
const fmtDateLongue = (iso) => (iso ? new Date(iso).toLocaleString('fr-CH', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Zurich' }) : '');

// Même règle que missingImagesLabel de l'app : couverture ET slides.
function imagesManquantes(b) {
  if (!b) return null;
  const slides = b.content_instagram && b.content_instagram.image_urls;
  const couv = !!(b.content_blog && b.content_blog.cover_image_url) || !!b.image_generated_at;
  const sl = (Array.isArray(slides) && slides.length > 0) || !!b.slides_rendered_at;
  if (couv && sl) return null;
  if (!couv && !sl) return 'ni image de couverture ni images Instagram';
  return couv ? 'pas d\'images Instagram' : 'pas d\'image de couverture';
}

function btn(texte, genre = 'adm-btn-clair') { const b = el('button', `adm-btn ${genre}`, texte); b.type = 'button'; return b; }

async function chargerContenu() {
  contenu.ed = null;
  const zone = $('contenuZone');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  const [prop, prog, src, st] = await Promise.allSettled([
    appelerContenu('editorial-proposals-list', 'list'),
    appelerContenu('editorial-bundle-actions', 'list_scheduled_bundles'),
    appelerContenu('editorial-bundle-actions', 'count_bundle_sources'),
    appelerContenu('editorial-stats', 'stats'),
  ]);
  const erreurs = [prop, prog].filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  contenu.propositions = prop.status === 'fulfilled' ? prop.value.proposals || [] : [];
  contenu.lot = prop.status === 'fulfilled' ? prop.value.batch_id : null;
  contenu.bundles = prop.status === 'fulfilled' ? prop.value.bundles || [] : [];
  contenu.programmes = prog.status === 'fulfilled' ? prog.value.scheduled || [] : [];
  contenu.sources = src.status === 'fulfilled' ? src.value.counts || {} : {};
  contenu.stats = st.status === 'fulfilled' ? st.value : null;
  afficherContenu();
  if (erreurs.length) message(`Chargement incomplet : ${erreurs.join(' ; ')}`, 'erreur');
}

function afficherContenu() {
  const zone = $('contenuZone');
  zone.replaceChildren();
  const occupe = !!contenu.occupe;

  // Bandeau + nouvelles propositions
  const intro = el('div', 'adm-carte');
  intro.append(el('h2', null, 'Thèmes de la semaine'),
    el('p', 'adm-aide', 'Chaque lundi à 6h, trois thèmes te sont proposés. Choisis-en un : l\'article du blog, la fiche premium, le carrousel Instagram, le post Google Business et la notification sont écrits automatiquement. Tu relis, tu corriges, puis tu programmes la publication.'));
  const bNouv = btn(contenu.occupe === 'nouveaux' ? 'Préparation…' : 'Proposer 3 nouveaux thèmes', 'adm-btn');
  bNouv.disabled = occupe;
  bNouv.addEventListener('click', nouveauxThemes);
  const actIntro = el('div', 'adm-actions adm-actions-soiree'); actIntro.append(bNouv);
  intro.append(actIntro);
  zone.append(intro);

  // Propositions
  zone.append(el('h2', 'adm-sous-titre', 'Propositions'));
  if (!contenu.propositions.length) {
    zone.append(el('p', 'adm-carte adm-aide', 'Aucune proposition en attente. Appuie sur « Proposer 3 nouveaux thèmes » pour en recevoir.'));
  } else {
    const grille = el('div', 'adm-propositions');
    contenu.propositions.forEach((p, i) => grille.append(carteProposition(p, i, occupe)));
    zone.append(grille);
  }

  // Bundles
  const enCours = contenu.bundles.filter((b) => ['chosen', 'drafted', 'validated'].includes(b.status));
  zone.append(el('h2', 'adm-sous-titre', 'En préparation'));
  if (!enCours.length) zone.append(el('p', 'adm-carte adm-aide', 'Rien en préparation. Choisis un thème ci-dessus pour démarrer.'));
  enCours.forEach((b) => zone.append(carteBundle(b, occupe)));

  if (contenu.programmes.length) {
    zone.append(el('h2', 'adm-sous-titre', `Publications programmées (${contenu.programmes.length})`));
    contenu.programmes.forEach((s) => zone.append(carteProgramme(s, occupe)));
  }

  const statsParId = new Map(((contenu.stats && contenu.stats.stats) || []).map((s) => [s.bundle_id, s]));
  const publies = contenu.bundles.filter((b) => b.status === 'published')
    .sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
  if (publies.length || statsParId.size) {
    zone.append(el('h2', 'adm-sous-titre', 'Publiés'));
    const t = contenu.stats && contenu.stats.totals;
    if (t) {
      const s = el('div', 'adm-stats');
      s.append(stat('Bundles publiés', t.total_bundles), stat('Vues des articles', t.total_article_views),
        stat('Vues des fiches premium', t.total_resource_views), stat('Clics sur la notification', t.total_push_clicks));
      zone.append(s);
    }
    const visibles = contenu.toutesPubliees ? publies : publies.slice(0, 5);
    visibles.forEach((b) => zone.append(cartePublie(b, statsParId.get(b.id))));
    if (publies.length > 5) {
      const plus = btn(contenu.toutesPubliees ? 'Afficher moins' : `Afficher les ${publies.length} publiés`);
      plus.addEventListener('click', () => { contenu.toutesPubliees = !contenu.toutesPubliees; afficherContenu(); });
      zone.append(plus);
    }
  }

  // Retirer un article du site (comme l'ancien onglet Blog de l'app) :
  // l'article reste dans la base, il disparaît seulement de caniplus.ch/blog.
  zone.append(el('h2', 'adm-sous-titre', 'Articles en ligne'));
  const blocArt = el('div', 'adm-carte');
  const bArt = btn(contenu.articles ? 'Masquer la liste' : 'Afficher les articles en ligne', 'adm-btn-clair');
  bArt.addEventListener('click', async () => {
    if (contenu.articles) { contenu.articles = null; afficherContenu(); return; }
    bArt.disabled = true;
    try {
      const d = await appelerContenu('admin-query', 'list_articles');
      contenu.articles = (d.articles || []).filter((x) => x.pushed_to_site)
        .sort((x, y) => String(y.published_at || y.created_at || '').localeCompare(String(x.published_at || x.created_at || '')));
    } catch (e) { message(e.message, 'erreur'); }
    afficherContenu();
  });
  blocArt.append(el('p', 'adm-aide', 'Pour retirer un article publié par erreur. Il reste dans la base et tu pourras le republier.'), bArt);
  (contenu.articles || []).forEach((x) => {
    const ligne = el('div', 'adm-creneau');
    ligne.append(el('span', null, `${x.title}${x.published_at ? ` (${fmtDate(x.published_at)})` : ''}`));
    const r = btn('Retirer du site', 'adm-btn-clair adm-btn-danger');
    r.addEventListener('click', async () => {
      if (!window.confirm(`Retirer « ${x.title} » de caniplus.ch ?\n\nL'article reste dans la base, il disparaît seulement du blog public (1 à 2 minutes).`)) return;
      r.disabled = true;
      try {
        await appelerContenu('publish-article-to-github', 'unpublish', { article_id: x.id });
        message(`« ${x.title} » retiré du site.`, 'ok');
        contenu.articles = contenu.articles.filter((y) => y.id !== x.id);
        afficherContenu();
      } catch (e) { message(`Retrait impossible : ${e.message}`, 'erreur'); r.disabled = false; }
    });
    ligne.append(r);
    blocArt.append(ligne);
  });
  if (contenu.articles && !contenu.articles.length) blocArt.append(el('p', 'adm-aide', 'Aucun article en ligne.'));
  zone.append(blocArt);
}

function carteProposition(p, i, occupe) {
  const c = el('div', 'adm-carte adm-proposition');
  c.append(el('span', 'adm-prop-num', `Proposition ${i + 1}`), el('strong', 'adm-soiree-titre', p.theme));
  if (p.theme_description) c.append(el('p', 'adm-prop-texte', p.theme_description));
  if (p.theme_rationale) c.append(el('p', 'adm-aide adm-pourquoi', `Pourquoi : ${p.theme_rationale}`));
  const choisir = btn(contenu.occupe === `choix-${p.id}` ? 'Écriture du contenu…' : 'Choisir ce thème', 'adm-btn');
  const autre = btn(contenu.occupe === `reroll-${p.id}` ? 'Nouvelle proposition…' : 'Proposer un autre thème à la place');
  choisir.disabled = occupe; autre.disabled = occupe;
  choisir.addEventListener('click', () => choisirTheme(p));
  autre.addEventListener('click', () => rerollTheme(p));
  const a = el('div', 'adm-actions adm-actions-soiree'); a.append(choisir, autre);
  c.append(a);
  if (contenu.occupe === `choix-${p.id}`) c.append(el('p', 'adm-aide', 'Ça prend une à deux minutes. Garde la page ouverte.'));
  return c;
}

async function occuper(cle, fn) {
  contenu.occupe = cle; message(''); afficherContenu();
  try { await fn(); } finally { contenu.occupe = null; }
  await chargerContenu();
}

function nouveauxThemes() {
  if (!window.confirm('Recevoir 3 nouvelles propositions de thèmes maintenant ?\n\nCela utilise l\'IA (environ 0.10 CHF).')) return;
  occuper('nouveaux', async () => {
    try {
      const d = await appelerContenu('admin-query', 'trigger_propose_themes');
      if (d && d.skipped) message(`Il y a déjà ${d.recent_count} propositions cette semaine : choisis-en une avant d'en demander d'autres.`, 'info');
      else message('Trois nouveaux thèmes sont arrivés.', 'ok');
    } catch (e) { message(e.message, 'erreur'); }
  });
}

function choisirTheme(p) {
  if (!window.confirm(`Choisir « ${p.theme} » comme thème de la semaine ?\n\nLes 2 autres propositions sont archivées, puis tout le contenu est écrit automatiquement (article, fiche premium, carrousel Instagram, post Google Business, notification). Compte une à deux minutes, environ 0.10 CHF.`)) return;
  occuper(`choix-${p.id}`, async () => {
    try {
      await appelerContenu('admin-query', 'choose_editorial_theme', { bundle_id: p.id });
    } catch (e) { message(e.message, 'erreur'); return; }
    try {
      await appelerContenu('editorial-bundle-actions', 'trigger_generate_bundle', { bundle_id: p.id });
      message(`Le contenu de « ${p.theme} » est prêt à relire, dans « En préparation ».`, 'ok');
    } catch (e) {
      message(`Le thème « ${p.theme} » est bien choisi, mais l'écriture du contenu a échoué : ${e.message}. Tu peux la relancer depuis « En préparation ».`, 'erreur');
    }
  });
}

function rerollTheme(p) {
  if (!window.confirm('Remplacer cette proposition par un autre thème ?\n\nCela utilise l\'IA (environ 0.03 CHF).')) return;
  occuper(`reroll-${p.id}`, async () => {
    try { await appelerContenu('editorial-bundle-actions', 'reroll_proposal', { bundle_id: p.id }); message('Nouvelle proposition reçue.', 'ok'); } catch (e) { message(e.message, 'erreur'); }
  });
}

function puceSources(n) { return n > 0 ? puce(`${n} source${n > 1 ? 's' : ''} scientifique${n > 1 ? 's' : ''}`, 'neutre') : null; }

function carteBundle(b, occupe) {
  const c = el('div', `adm-carte adm-bundle${b.status === 'drafted' ? ' adm-a-traiter' : ''}`);
  c.append(el('strong', 'adm-soiree-titre', b.theme));
  const dates = [b.chosen_at && `Choisi le ${fmtJourCourt(b.chosen_at)}`, b.drafted_at && `écrit le ${fmtJourCourt(b.drafted_at)}`, b.validated_at && `validé le ${fmtJourCourt(b.validated_at)}`].filter(Boolean);
  if (dates.length) c.append(el('div', 'adm-aide', dates.join(' · ')));
  const puces = el('div', 'adm-puces');
  const [lib, genre] = STATUTS_BUNDLE[b.status] || [b.status, 'neutre'];
  puces.append(puce(lib, genre));
  const ps = puceSources(contenu.sources[b.id]); if (ps) puces.append(ps);
  if (b.status !== 'chosen') {
    const manque = imagesManquantes(b);
    puces.append(manque ? puce(manque.charAt(0).toUpperCase() + manque.slice(1), 'ambre') : puce('Images prêtes', 'vert'));
  }
  c.append(puces);

  const retour = el('p', 'adm-ligne'); retour.hidden = true;
  const dire = (t, ok) => { retour.textContent = t; retour.className = `adm-ligne ${ok ? 'adm-ok' : 'adm-ko'}`; retour.hidden = false; };
  const actions = el('div', 'adm-actions adm-actions-soiree');
  if (b.status === 'chosen') {
    const gen = btn(contenu.occupe === `gen-${b.id}` ? 'Écriture du contenu…' : 'Écrire le contenu', 'adm-btn');
    gen.disabled = occupe;
    gen.addEventListener('click', () => {
      if (!window.confirm(`Écrire tout le contenu de « ${b.theme} » ?\n\nArticle, fiche premium, carrousel Instagram, post Google Business et notification. Environ 0.10 CHF, une à deux minutes.`)) return;
      occuper(`gen-${b.id}`, async () => {
        try { await appelerContenu('editorial-bundle-actions', 'trigger_generate_bundle', { bundle_id: b.id }); message(`Le contenu de « ${b.theme} » est prêt à relire.`, 'ok'); } catch (e) { message(e.message, 'erreur'); }
      });
    });
    actions.append(gen);
  } else {
    const voir = btn(b.status === 'drafted' ? 'Relire et modifier' : 'Ouvrir', b.status === 'drafted' ? 'adm-btn' : 'adm-btn-clair');
    voir.disabled = occupe;
    voir.addEventListener('click', () => ouvrirEditeur(b.id));
    actions.append(voir);
  }
  const archiver = btn('Archiver');
  archiver.disabled = occupe;
  archiver.addEventListener('click', async () => {
    if (!window.confirm(`Archiver « ${b.theme} » ?\n\nIl disparaît de la liste et ne sera pas publié. Rien n'est effacé dans la base.`)) return;
    archiver.disabled = true;
    try { await appelerContenu('admin-query', 'archive_editorial_bundle', { bundle_id: b.id }); message(`« ${b.theme} » archivé.`, 'ok'); chargerContenu(); } catch (e) { dire(e.message, false); archiver.disabled = false; }
  });
  actions.append(archiver);
  c.append(actions);

  if (b.status === 'drafted' || b.status === 'validated') c.append(formProgrammer(b, dire, occupe));
  c.append(retour);
  return c;
}

function formProgrammer(b, dire, occupe) {
  const f = el('form', 'adm-programmer');
  const min = versChampDateHeure(new Date(Date.now() + 30 * 60 * 1000).toISOString());
  const date = entree('datetime-local', contenu.dates[b.id] || '', { min });
  date.addEventListener('input', () => { contenu.dates[b.id] = date.value; });
  const ok = btn('Programmer', 'adm-btn'); ok.type = 'submit'; ok.disabled = occupe;
  f.append(champ('Programmer la publication', date, 'L\'article, la fiche premium et la notification partent tout seuls à cette date.'), ok);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!date.value) { dire('Choisis d\'abord une date et une heure.', false); return; }
    const quand = new Date(date.value);
    if (Number.isNaN(quand.getTime())) { dire('Date invalide.', false); return; }
    const manque = imagesManquantes(b);
    if (manque && !window.confirm(`« ${b.theme} » a ${manque}.\n\nLa publication automatique marche quand même : l'article part avec l'image générique du site et le carrousel Instagram est sauté.\n\nProgrammer quand même ?`)) return;
    if (!window.confirm(`Programmer la publication de « ${b.theme} » pour le ${fmtDateLongue(quand.toISOString())} ?\n\nTout part automatiquement à cette date : article, fiche premium et notification.`)) return;
    ok.disabled = true;
    try {
      await appelerContenu('editorial-bundle-actions', 'schedule_editorial_bundle', { bundle_id: b.id, scheduled_for: quand.toISOString() });
      delete contenu.dates[b.id];
      message(`« ${b.theme} » est programmé pour le ${fmtDateLongue(quand.toISOString())}.`, 'ok');
      chargerContenu();
    } catch (e2) { dire(e2.message, false); ok.disabled = false; }
  });
  return f;
}

function carteProgramme(s, occupe) {
  const c = el('div', 'adm-carte adm-bundle');
  c.append(el('strong', 'adm-soiree-titre', s.theme), el('div', 'adm-prop-texte', `Publication prévue le ${fmtDateLongue(s.scheduled_for)}`));
  if (s.blog_title) c.append(el('div', 'adm-aide', `Article : ${s.blog_title}`));
  const puces = el('div', 'adm-puces'); puces.append(puce('Programmé', 'vert'));
  const ps = puceSources(contenu.sources[s.id]); if (ps) puces.append(ps);
  const ligne = contenu.bundles.find((b) => b.id === s.id);
  const manque = ligne && imagesManquantes(ligne);
  if (manque) puces.append(puce(manque.charAt(0).toUpperCase() + manque.slice(1), 'ambre'));
  c.append(puces);
  const retour = el('p', 'adm-ligne'); retour.hidden = true;
  const voir = btn('Ouvrir'); voir.disabled = occupe;
  voir.addEventListener('click', () => ouvrirEditeur(s.id));
  const deprog = btn('Déprogrammer'); deprog.disabled = occupe;
  deprog.addEventListener('click', async () => {
    if (!window.confirm(`Annuler la programmation de « ${s.theme} » ?\n\nIl revient dans « En préparation ».`)) return;
    deprog.disabled = true;
    try { await appelerContenu('editorial-bundle-actions', 'unschedule_editorial_bundle', { bundle_id: s.id }); message(`« ${s.theme} » n'est plus programmé.`, 'ok'); chargerContenu(); } catch (e) {
      retour.textContent = e.message; retour.className = 'adm-ligne adm-ko'; retour.hidden = false; deprog.disabled = false;
    }
  });
  const a = el('div', 'adm-actions adm-actions-soiree'); a.append(voir, deprog);
  c.append(a, retour);
  return c;
}

function cartePublie(b, s) {
  const c = el('div', 'adm-carte adm-bundle');
  c.append(el('strong', 'adm-soiree-titre', b.theme), el('div', 'adm-aide', `Publié le ${fmtDate(b.published_at)}`));
  if (s) c.append(el('p', 'adm-prop-texte', `${s.article_views || 0} vues de l'article · ${s.resource_views || 0} vues de la fiche · ${s.push_clicks || 0} clics sur la notification`));
  const a = el('div', 'adm-actions adm-actions-soiree');
  if (s && s.article_slug) {
    const l = el('a', 'adm-btn adm-btn-clair', 'Voir l\'article'); l.href = `https://caniplus.ch/blog/${encodeURIComponent(s.article_slug)}`; l.target = '_blank'; l.rel = 'noopener';
    a.append(l);
  }
  const voir = btn('Ouvrir'); voir.addEventListener('click', () => ouvrirEditeur(b.id));
  a.append(voir);
  c.append(a);
  return c;
}

// ── Éditeur d'un bundle ──
// Message en haut de page, ramené à l'écran : sur téléphone le bouton
// utilisé est souvent loin en dessous.
function annoncer(texte, genre) { message(texte, genre); $('admMessage').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
const cleSlides = (b) => JSON.stringify(((b && b.content_instagram && b.content_instagram.slides) || []).map((s) => [(s && s.title) || '', (s && s.body) || '']));
const ONGLETS_ED = [['blog', 'Article'], ['premium', 'Fiche premium'], ['instagram', 'Instagram'], ['google_business', 'Google Business'], ['facebook', 'Facebook'], ['notification', 'Notification']];

async function ouvrirEditeur(id) {
  const zone = $('contenuZone');
  message('');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  window.scrollTo(0, 0);
  try {
    const d = await appelerContenu('editorial-bundle-actions', 'get_editorial_bundle', { bundle_id: id });
    contenu.ed = { id, bundle: d.bundle, dirty: false, onglet: 'blog', cleRendu: cleSlides(d.bundle), apercu: false, occupe: null, publication: null };
    afficherEditeur();
  } catch (e) {
    zone.replaceChildren(el('p', 'adm-erreur', e.message));
    const r = btn('Retour à la liste'); r.addEventListener('click', chargerContenu); zone.append(r);
  }
}

async function rechargerBundle() {
  const ed = contenu.ed;
  const d = await appelerContenu('editorial-bundle-actions', 'get_editorial_bundle', { bundle_id: ed.id });
  if (d && d.bundle) ed.bundle = d.bundle;
  return ed.bundle;
}

function afficherEditeur() {
  const ed = contenu.ed;
  const b = ed.bundle;
  const lecture = b.status === 'published';
  const zone = $('contenuZone');
  zone.replaceChildren();

  const retour = el('button', 'adm-lien', 'Retour à la liste'); retour.type = 'button';
  retour.addEventListener('click', () => {
    if (ed.dirty && !window.confirm('Tu as des modifications pas encore enregistrées. Quitter quand même ?')) return;
    chargerContenu();
  });
  const tete = el('div', 'adm-carte');
  const [lib, genre] = STATUTS_BUNDLE[b.status] || [b.status, 'neutre'];
  const puces = el('div', 'adm-puces'); puces.append(puce(lib, genre));
  const etat = el('span', 'adm-statut adm-puce-ambre', 'Modifié, pas encore enregistré'); etat.hidden = !ed.dirty; puces.append(etat);
  tete.append(retour, el('h2', 'adm-ed-titre', b.theme), puces);
  if (b.status === 'scheduled' && b.scheduled_for) tete.append(el('p', 'adm-aide', `Publication prévue le ${fmtDateLongue(b.scheduled_for)}.`));
  if (lecture) {
    const p = el('p', 'adm-aide', `Publié le ${fmtDate(b.published_at)}. Le contenu n'est plus modifiable ici.`);
    tete.append(p);
  }
  const slug = b.content_blog && b.content_blog.slug;
  const res = ed.publication;
  const slugPublie = (res && res.log && res.log.article && res.log.article.slug) || (lecture ? slug : null);
  const actions = el('div', 'adm-actions adm-actions-soiree');
  const bSave = btn(ed.occupe === 'save' ? 'Enregistrement…' : 'Enregistrer', 'adm-btn');
  if (!lecture) actions.append(bSave);
  if (b.status === 'drafted') {
    const bVal = btn(ed.occupe === 'valider' ? 'Validation…' : 'Valider', 'adm-btn-vert');
    bVal.addEventListener('click', validerBundle);
    actions.append(bVal);
  }
  if (b.status === 'drafted' || b.status === 'validated') {
    const bPub = btn(ed.occupe === 'publier' ? 'Publication…' : 'Publier maintenant');
    bPub.addEventListener('click', publierBundle);
    actions.append(bPub);
  }
  if (slugPublie) {
    const l = el('a', 'adm-btn adm-btn-clair', 'Voir l\'article en ligne'); l.href = `https://caniplus.ch/blog/${encodeURIComponent(slugPublie)}`; l.target = '_blank'; l.rel = 'noopener';
    actions.append(l);
  }
  actions.querySelectorAll('button').forEach((x) => { x.disabled = !!ed.occupe; });
  bSave.disabled = !!ed.occupe || !ed.dirty;
  bSave.addEventListener('click', () => enregistrerBundle());
  tete.append(actions);
  if (b.status === 'drafted') tete.append(el('p', 'adm-aide', 'Pour programmer une date, valide puis reviens à la liste : le choix de la date est sous le bundle.'));
  if (res && res.success) {
    const lignes = ['Publication réussie.'];
    if (res.log && res.log.push) lignes.push(`Notification envoyée à ${res.log.push.sent} sur ${res.log.push.total_subs} abonnés${res.log.push.failed > 0 ? ` (${res.log.push.failed} échecs)` : ''}.`);
    tete.append(el('p', 'adm-ligne adm-ok', lignes.join(' ')));
  }
  const barre = el('div', 'adm-ed-barre');
  const bSave2 = btn('Enregistrer', 'adm-btn');
  bSave2.addEventListener('click', () => enregistrerBundle());
  barre.append(bSave2, el('span', 'adm-aide', 'Modifications pas encore enregistrées'));
  ed.marquer = () => {
    etat.hidden = !ed.dirty;
    bSave.disabled = !!ed.occupe || !ed.dirty;
    barre.hidden = lecture || !ed.dirty || !!ed.occupe;
  };
  zone.append(tete);

  zone.append(carteImages(b, lecture));

  const onglets = el('div', 'adm-filtres adm-ed-onglets');
  onglets.setAttribute('role', 'group'); onglets.setAttribute('aria-label', 'Partie du bundle');
  ONGLETS_ED.forEach(([k, l]) => {
    const o = el('button', 'adm-filtre', l); o.type = 'button';
    o.setAttribute('aria-pressed', String(ed.onglet === k));
    o.addEventListener('click', () => { ed.onglet = k; ed.apercu = false; afficherEditeur(); });
    onglets.append(o);
  });
  zone.append(onglets);
  const panneau = el('div', 'adm-carte adm-form adm-ed-panneau');
  remplirPanneau(panneau, b, lecture);
  zone.append(panneau, barre);
  ed.marquer();
}

function carteImages(b, lecture) {
  const ed = contenu.ed;
  const blog = b.content_blog || {};
  const ig = b.content_instagram || {};
  const urls = Array.isArray(ig.image_urls) ? ig.image_urls : [];
  const prevues = Array.isArray(ig.slides) ? ig.slides.length : 0;
  const c = el('div', 'adm-carte');
  c.append(el('h2', null, 'Images'));
  const ligne = el('div', 'adm-images');
  if (blog.cover_image_url) {
    const a = el('a', 'adm-couv'); a.href = blog.cover_image_url; a.target = '_blank'; a.rel = 'noopener';
    const img = el('img'); img.src = blog.cover_image_url; img.alt = blog.cover_image_alt || ''; img.loading = 'lazy';
    a.append(img); ligne.append(a);
  } else {
    ligne.append(el('div', 'adm-couv adm-couv-vide', 'Pas de couverture'));
  }
  const infos = el('div', 'adm-images-infos');
  infos.append(el('p', 'adm-ligne', `Couverture : ${blog.cover_image_url ? 'prête' : 'absente'}${b.cover_breed ? ` (${b.cover_breed})` : ''}`),
    el('p', 'adm-ligne', `Images Instagram : ${urls.length ? `${urls.length} prête${urls.length > 1 ? 's' : ''}` : 'aucune'}${prevues ? ` sur ${prevues} prévue${prevues > 1 ? 's' : ''}` : ''}`));
  ligne.append(infos);
  c.append(ligne);
  if (urls.length) {
    const g = el('div', 'adm-slides');
    urls.forEach((u, i) => {
      const a = el('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener';
      const img = el('img'); img.src = u; img.alt = `Image Instagram ${i + 1}`; img.loading = 'lazy';
      a.append(img); g.append(a);
    });
    c.append(g);
  }
  const manque = !blog.cover_image_url || !urls.length;
  if (manque) {
    c.append(el('p', 'adm-ligne adm-ko', !blog.cover_image_url && !urls.length
      ? 'Ni couverture ni images Instagram. La publication reste possible : l\'article part avec l\'image générique du site et Instagram est sauté.'
      : !blog.cover_image_url
        ? 'Pas de couverture : l\'article part avec l\'image générique du site sur Facebook et Google Business.'
        : 'Pas d\'images Instagram : Instagram publie une seule image (la couverture) au lieu du carrousel.'));
  }
  if (!lecture) {
    const retour = el('p', 'adm-ligne'); retour.hidden = true;
    const dire = (t, ok) => { retour.textContent = t; retour.className = `adm-ligne ${ok ? 'adm-ok' : 'adm-ko'}`; retour.hidden = false; };
    const bCouv = btn(ed.occupe === 'couv' ? 'Création…' : blog.cover_image_url ? 'Refaire la couverture' : 'Créer la couverture', 'adm-btn');
    const bSlides = btn(ed.occupe === 'slides' ? 'Création…' : 'Refaire les images Instagram');
    bCouv.disabled = !!ed.occupe; bSlides.disabled = !!ed.occupe || prevues === 0;
    bCouv.addEventListener('click', async () => {
      if (!window.confirm('Refaire la couverture ?\n\nUne nouvelle race et une nouvelle scène sont tirées au sort, et l\'image actuelle est remplacée.')) return;
      ed.occupe = 'couv'; afficherEditeur();
      try {
        const d = await appelerContenu('generate-editorial-cover', undefined, { bundle_id: ed.id });
        await rechargerBundleSansPerdre();
        ed.occupe = null; afficherEditeur();
        annoncer(`Nouvelle couverture prête${d && d.cover_breed ? ` (${d.cover_breed})` : ''}.`, 'ok');
      } catch (e) { ed.occupe = null; afficherEditeur(); annoncer(e.message, 'erreur'); }
    });
    bSlides.addEventListener('click', async () => {
      if (ed.dirty) { dire('Enregistre d\'abord tes modifications : les images sont faites à partir du texte enregistré.', false); return; }
      await refaireSlides();
    });
    const a = el('div', 'adm-actions adm-actions-soiree'); a.append(bCouv, bSlides);
    c.append(a, retour);
  }
  return c;
}

// Après une image refaite, on garde le texte en cours de saisie s'il y en a.
async function rechargerBundleSansPerdre() {
  const ed = contenu.ed;
  if (!ed.dirty) { await rechargerBundle(); return; }
  const local = ed.bundle;
  const frais = await rechargerBundle();
  ed.bundle = {
    ...frais,
    content_blog: { ...(local.content_blog || {}), cover_image_url: (frais.content_blog || {}).cover_image_url, cover_image_alt: (frais.content_blog || {}).cover_image_alt },
    content_premium: local.content_premium, content_instagram: { ...(local.content_instagram || {}), image_urls: (frais.content_instagram || {}).image_urls },
    content_google_business: local.content_google_business, content_notification: local.content_notification, content_facebook: local.content_facebook,
  };
}

async function refaireSlides() {
  const ed = contenu.ed;
  ed.occupe = 'slides'; afficherEditeur();
  try {
    const d = await appelerContenu('render-instagram-slides', undefined, { bundle_id: ed.id });
    const frais = await rechargerBundle();
    ed.cleRendu = cleSlides(frais);
    ed.occupe = null; afficherEditeur();
    annoncer(`${(d && d.count) || 0} images Instagram prêtes.`, 'ok');
    return true;
  } catch (e) {
    ed.occupe = null; afficherEditeur(); annoncer(e.message, 'erreur');
    return false;
  }
}

function zoneTexte(valeur, rows, classe = '') {
  const t = document.createElement('textarea');
  t.className = `adm-textarea ${classe}`.trim(); t.rows = rows; t.value = valeur || '';
  return t;
}

// Relie un champ à content_<section>.<cle>. lire/ecrire convertissent
// (tags en tableau, nombre…), comme l'éditeur de l'app.
function lier(input, section, cle, { lire = (v) => v, ecrire = (v) => v, lecture } = {}) {
  const ed = contenu.ed;
  const obj = ed.bundle[`content_${section}`] || {};
  input.value = ecrire(obj[cle]) ?? '';
  input.disabled = !!lecture;
  input.addEventListener('input', () => {
    ed.bundle[`content_${section}`] = { ...(ed.bundle[`content_${section}`] || {}), [cle]: lire(input.value) };
    ed.dirty = true;
    if (ed.marquer) ed.marquer();
  });
  return input;
}

function copier(texte, bouton) {
  const fin = (ok) => { const t = bouton.textContent; bouton.textContent = ok ? 'Copié' : 'Copie impossible'; setTimeout(() => { bouton.textContent = t; }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(texte).then(() => fin(true), () => fin(false));
  else fin(false);
}

const echapper = (s) => String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function apercuArticle(blog) {
  const f = document.createElement('iframe');
  f.className = 'adm-apercu';
  f.setAttribute('sandbox', '');
  f.title = 'Aperçu de l\'article';
  f.srcdoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">
<style>body{font-family:Inter,system-ui,sans-serif;color:#1f1f20;line-height:1.65;margin:0;padding:16px;font-size:16px}h1,h2,h3{font-family:'Playfair Display',Georgia,serif;line-height:1.25}h1{font-size:26px}img{max-width:100%;height:auto;border-radius:10px}a{color:#176E94}.ex{color:#555;font-size:17px}</style></head><body>
${blog.cover_image_url ? `<img src="${echapper(blog.cover_image_url)}" alt="${echapper(blog.cover_image_alt)}">` : ''}
<h1>${echapper(blog.title)}</h1>${blog.excerpt ? `<p class="ex">${echapper(blog.excerpt)}</p>` : ''}${blog.content_html || ''}</body></html>`;
  return f;
}

function remplirPanneau(p, b, lecture) {
  const ed = contenu.ed;
  const o = { lecture };
  const tags = { lire: (v) => v.split(',').map((t) => t.trim()).filter(Boolean), ecrire: (v) => (Array.isArray(v) ? v.join(', ') : '') };
  if (ed.onglet === 'blog') {
    const bl = b.content_blog || {};
    const bAp = btn(ed.apercu ? 'Revenir aux champs' : 'Voir l\'aperçu de l\'article', 'adm-btn');
    bAp.addEventListener('click', () => { ed.apercu = !ed.apercu; afficherEditeur(); });
    p.append(bAp);
    if (ed.apercu) { p.append(el('p', 'adm-aide', 'Aperçu du texte tel qu\'il est en ce moment, enregistré ou non. La mise en page finale est celle du blog.'), apercuArticle(bl)); return; }
    p.append(
      champ('Titre', lier(entree('text'), 'blog', 'title', o)),
      champ('Adresse de la page (slug)', lier(entree('text'), 'blog', 'slug', o), 'caniplus.ch/blog/ suivi de ce texte. Évite de le changer une fois publié.'),
      champ('Résumé', lier(zoneTexte('', 3), 'blog', 'excerpt', o)),
      champ('Texte de l\'article (HTML)', lier(zoneTexte('', 16, 'adm-textarea-code'), 'blog', 'content_html', o), 'Garde les balises comme <h2> ou <p>. Le bouton « Voir l\'aperçu » montre le rendu.'),
      champ('Temps de lecture (minutes)', lier(entree('number', '', { min: '1', step: '1' }), 'blog', 'read_time_min', { ...o, lire: (v) => parseInt(v, 10) || 5, ecrire: (v) => String(v ?? 5) })),
      champ('Mots-clés (séparés par des virgules)', lier(entree('text'), 'blog', 'tags', { ...o, ...tags })),
      champ('Titre pour Google', lier(entree('text'), 'blog', 'meta_title', o)),
      champ('Description pour Google', lier(zoneTexte('', 3), 'blog', 'meta_description', o)),
      champ('Description de l\'image de couverture', lier(entree('text'), 'blog', 'cover_image_alt', o), 'Lue par les lecteurs d\'écran et par Google.'),
      champ('Scène de la photo de couverture', lier(zoneTexte('', 3), 'blog', 'image_prompt', o), 'Ce qui se passe sur la photo, sans citer de race : la race est tirée au sort pour changer à chaque article. Sert au bouton « Refaire la couverture ».'),
    );
    if (b.image_generation_prompt) p.append(champ('Consigne réellement utilisée pour l\'image', el('p', 'adm-cours-note', b.image_generation_prompt)));
  } else if (ed.onglet === 'premium') {
    p.append(
      el('p', 'adm-aide', 'La fiche pratique réservée aux membres premium, publiée dans l\'espace en même temps que l\'article.'),
      champ('Titre', lier(entree('text'), 'premium', 'title', o)),
      champ('Texte de la fiche', lier(zoneTexte('', 20, 'adm-textarea-code'), 'premium', 'body_markdown', o), 'Format Markdown : ## pour un intertitre, - pour une liste, **gras**.'),
    );
  } else if (ed.onglet === 'instagram') {
    const ig = b.content_instagram || {};
    const slides = Array.isArray(ig.slides) ? ig.slides : [];
    p.append(
      champ('Texte sous le carrousel', lier(zoneTexte('', 7), 'instagram', 'caption', o)),
      champ('Hashtags (séparés par des espaces)', lier(entree('text'), 'instagram', 'hashtags', { ...o, lire: (v) => v.split(/\s+/).map((t) => t.trim()).filter(Boolean), ecrire: (v) => (Array.isArray(v) ? v.join(' ') : '') })),
      el('strong', null, `Images du carrousel (${slides.length})`),
      el('p', 'adm-aide', 'Si tu changes le texte d\'une image, ses images Instagram sont refaites toutes seules à l\'enregistrement.'),
    );
    slides.forEach((s, i) => {
      const bloc = el('div', 'adm-slide');
      const titre = entree('text', s.title || '', { 'aria-label': `Titre de l'image ${i + 1}` });
      const corps = zoneTexte(s.body, 3);
      corps.setAttribute('aria-label', `Texte de l'image ${i + 1}`);
      [titre, corps].forEach((x, j) => {
        x.disabled = lecture;
        x.addEventListener('input', () => {
          const liste = [...((ed.bundle.content_instagram || {}).slides || [])];
          liste[i] = { ...liste[i], [j === 0 ? 'title' : 'body']: x.value };
          ed.bundle.content_instagram = { ...(ed.bundle.content_instagram || {}), slides: liste };
          ed.dirty = true; if (ed.marquer) ed.marquer();
        });
      });
      bloc.append(el('span', 'adm-prop-num', `Image ${i + 1}`), champ('Titre', titre), champ('Texte', corps));
      p.append(bloc);
    });
    const cp = btn('Copier le texte et les hashtags');
    cp.addEventListener('click', () => { const g = ed.bundle.content_instagram || {}; copier(`${g.caption || ''}\n\n${(g.hashtags || []).join(' ')}`, cp); });
    p.append(cp);
  } else if (ed.onglet === 'google_business') {
    p.append(
      champ('Titre (50 caractères au plus)', lier(entree('text', '', { maxlength: '80' }), 'google_business', 'title', o)),
      champ('Texte (150 à 200 mots)', lier(zoneTexte('', 9), 'google_business', 'body', o)),
      champ('Bouton d\'action', lier(entree('text'), 'google_business', 'cta', o)),
    );
    const cp = btn('Copier le post complet');
    cp.addEventListener('click', () => { const g = ed.bundle.content_google_business || {}; copier(`${g.title || ''}\n\n${g.body || ''}\n\n${g.cta || ''}`, cp); });
    p.append(cp);
  } else if (ed.onglet === 'facebook') {
    const t = lier(zoneTexte('', 9), 'facebook', 'message', o);
    t.placeholder = 'Laisse vide pour reprendre le texte Google Business. Sinon : une accroche courte sur la première ligne, puis des paragraphes séparés par une ligne vide.';
    const aide = el('span', 'adm-aide');
    const maj = () => {
      const v = t.value; const l1 = v.split('\n')[0] || '';
      aide.textContent = (v
        ? `${v.length} caractères, première ligne ${l1.length}.${l1.length > 120 ? ' Facebook coupe vers 120 : raccourcis l\'accroche.' : ''}`
        : 'Vide : Facebook reçoit le texte Google Business.') + ' Pas de lien dans le texte, la carte de l\'article est ajoutée toute seule. Pas de hashtags sur Facebook.';
    };
    t.addEventListener('input', maj); maj();
    const ch = champ('Texte du post Facebook', t); ch.append(aide);
    p.append(ch);
  } else {
    p.append(
      el('p', 'adm-aide', 'La notification envoyée aux membres de l\'app au moment de la publication.'),
      champ('Titre', lier(entree('text'), 'notification', 'title', o)),
      champ('Texte', lier(zoneTexte('', 4), 'notification', 'body', o)),
    );
  }
}

async function enregistrerBundle() {
  const ed = contenu.ed;
  const b = ed.bundle;
  ed.occupe = 'save'; afficherEditeur();
  try {
    const d = await appelerContenu('editorial-bundle-actions', 'update_editorial_bundle_content', {
      bundle_id: ed.id,
      content_blog: b.content_blog, content_premium: b.content_premium, content_instagram: b.content_instagram,
      content_google_business: b.content_google_business, content_notification: b.content_notification, content_facebook: b.content_facebook,
    });
    ed.bundle = d.bundle; ed.dirty = false; ed.occupe = null;
    // Texte des slides changé depuis le dernier rendu : on refait les images,
    // sinon les PNG publiés ne correspondraient plus au texte (comme l'app).
    const cle = cleSlides(d.bundle);
    const dejaRendues = Array.isArray(d.bundle.content_instagram && d.bundle.content_instagram.image_urls) && d.bundle.content_instagram.image_urls.length > 0;
    if (dejaRendues && cle !== ed.cleRendu) {
      annoncer('Enregistré. Le texte des images Instagram a changé : elles sont refaites…', 'info');
      return await refaireSlides();
    }
    ed.cleRendu = cle;
    afficherEditeur();
    annoncer('Modifications enregistrées.', 'ok');
    return true;
  } catch (e) {
    ed.occupe = null; afficherEditeur(); annoncer(`Enregistrement impossible : ${e.message}`, 'erreur');
    return false;
  }
}

async function validerBundle() {
  const ed = contenu.ed;
  if (ed.dirty) {
    if (!window.confirm('Tu as des modifications pas encore enregistrées. Les enregistrer avant de valider ?')) return;
    if (!(await enregistrerBundle())) return;
  }
  if (!window.confirm('Valider ce bundle ? Il est alors prêt à être publié.')) return;
  ed.occupe = 'valider'; afficherEditeur();
  try {
    const d = await appelerContenu('editorial-bundle-actions', 'validate_editorial_bundle', { bundle_id: ed.id });
    ed.bundle = d.bundle; ed.occupe = null; afficherEditeur();
    annoncer('Bundle validé. Choisis sa date de publication dans la liste, ou publie-le maintenant.', 'ok');
  } catch (e) { ed.occupe = null; afficherEditeur(); annoncer(e.message, 'erreur'); }
}

async function publierBundle() {
  const ed = contenu.ed;
  if (ed.dirty) {
    if (!window.confirm('Tu as des modifications pas encore enregistrées. Les enregistrer avant de publier ?')) return;
    if (!(await enregistrerBundle())) return;
  }
  const manque = imagesManquantes(ed.bundle);
  if (manque && !window.confirm(`Ce bundle a ${manque}.\n\nTu peux publier quand même : l'article part avec l'image générique du site et le carrousel Instagram est sauté.\n\nPublier quand même ?`)) return;
  if (!window.confirm('Publier ce bundle MAINTENANT ?\n\n- l\'article est mis en ligne sur le blog, visible par tout le monde\n- la fiche premium est ajoutée dans l\'espace membre\n- une notification part aux abonnés')) return;
  ed.occupe = 'publier'; ed.publication = null; afficherEditeur();
  try {
    const d = await appelerContenu('editorial-bundle-actions', 'publish_editorial_bundle', { bundle_id: ed.id });
    ed.publication = d;
    await rechargerBundle();
    ed.occupe = null; afficherEditeur();
    annoncer('Bundle publié.', 'ok');
  } catch (e) { ed.occupe = null; afficherEditeur(); annoncer(`Publication impossible : ${e.message}`, 'erreur'); }
}

// ── Membres ───────────────────────────────────────────────────────────
// Trois besoins seulement (Tiffany, 29.11.2026) : retrouver une personne,
// offrir ou retirer le premium, supprimer un compte. Le suivi des membres
// et des cotisations vit dans le Google Sheets « Réinscriptions 2027 ».
// Mêmes actions qu'avant dans l'app : admin-query list_members,
// get_member_details, set_premium, delete_member (via admin-auth-proxy).
const membres = { liste: [], chiens: {}, ouvert: null, details: {} };
const appelerMembres = (action, payload = null) => appelerCours(action, payload, 'admin-query');
const premiumActif = (m) => m.premium_until && new Date(m.premium_until) > new Date();

async function chargerMembres() {
  const zone = $('membresListe');
  zone.replaceChildren(el('p', 'adm-aide', 'Chargement…'));
  try {
    const d = await appelerMembres('list_members');
    membres.liste = d.members || [];
    // Les noms des chiens servent à la recherche (« Rio »).
    try {
      const c = await appelerMembres('list_dogs');
      membres.chiens = {};
      (c.dogs || []).forEach((g) => { (membres.chiens[g.owner_id] = membres.chiens[g.owner_id] || []).push(g.name); });
    } catch (_e) { /* recherche sans les chiens */ }
    afficherMembres();
  } catch (e) {
    zone.replaceChildren(el('p', 'adm-erreur', e.message));
  }
}

function sansAccent(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

function afficherMembres() {
  const zone = $('membresListe');
  const q = sansAccent($('membresRecherche').value.trim());
  const filtre = $('membresFiltre').value;
  const liste = membres.liste.filter((m) => !filtre || (filtre === 'member' ? m.user_type === 'member' : m.user_type !== 'member')).filter((m) => !q || sansAccent([m.full_name, m.email, m.phone, (membres.chiens[m.id] || []).join(' ')].join(' ')).includes(q));
  zone.replaceChildren();
  const nbMembres = membres.liste.filter((m) => m.user_type === 'member').length;
  const nbPremium = membres.liste.filter(premiumActif).length;
  zone.append(el('p', 'adm-aide', `${membres.liste.length} compte${membres.liste.length > 1 ? 's' : ''}, dont ${nbMembres} membre${nbMembres > 1 ? 's' : ''} du club et ${nbPremium} avec le premium actif.${q || filtre ? ` ${liste.length} résultat${liste.length > 1 ? 's' : ''}.` : ''}`));
  liste.slice(0, q || filtre ? 200 : 60).forEach((m) => zone.append(carteMembre(m)));
  if (!q && liste.length > 60) zone.append(el('p', 'adm-aide', 'Les 60 comptes les plus récents sont affichés. Utilise la recherche pour les autres.'));
}
$('membresRecherche').addEventListener('input', () => afficherMembres());
$('membresFiltre').addEventListener('change', () => afficherMembres());

// Fin d'adhésion programmée : member_until = dernier jour comme membre
// (AAAA-MM-JJ). Le cron de la nuit la passe en externe le lendemain.
function lendemain(jour) { const d = new Date(`${jour}T12:00:00`); d.setDate(d.getDate() + 1); return d; }
const fmtJour = (d) => d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
const fmtJourCourtAn = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });

function carteMembre(m) {
  const c = el('div', 'adm-carte adm-membre');
  const tete = el('div', 'adm-tete');
  const qui = el('div');
  qui.append(el('strong', null, m.full_name || '(sans nom)'), el('div', 'adm-aide', [m.email, m.phone].filter(Boolean).join(' · ')));
  const chiens = membres.chiens[m.id];
  if (chiens && chiens.length) qui.append(el('div', 'adm-aide', `Chien${chiens.length > 1 ? 's' : ''} : ${chiens.join(', ')}`));
  const puces = el('div', 'adm-puces');
  puces.append(puce(m.user_type === 'member' ? 'Membre du club' : 'Externe', m.user_type === 'member' ? 'vert' : 'neutre'));
  if (m.user_type === 'member' && m.member_until) puces.append(puce(`Externe dès le ${fmtJourCourtAn(lendemain(m.member_until).toISOString().slice(0, 10))}`, 'ambre'));
  if (m.role === 'admin' || m.role === 'educatrice') puces.append(puce(m.role === 'admin' ? 'Admin' : 'Éducatrice', 'ambre'));
  if (premiumActif(m)) puces.append(puce(`Premium jusqu'au ${fmtDate(m.premium_until)}${m.stripe_subscription_id && !m.premium_cancel_at ? ' (abonnement)' : ''}`, 'vert'));
  tete.append(qui);
  c.append(tete, puces, el('p', 'adm-aide', `Compte créé le ${fmtDate(m.created_at)}`));

  const actions = el('div', 'adm-actions');
  const bDetail = el('button', 'adm-btn adm-btn-clair', membres.ouvert === m.id ? 'Fermer' : 'Détails'); bDetail.type = 'button';
  bDetail.addEventListener('click', () => { membres.ouvert = membres.ouvert === m.id ? null : m.id; afficherMembres(); });
  actions.append(bDetail);
  c.append(actions);
  if (membres.ouvert === m.id) c.append(detailMembre(m));
  return c;
}

function detailMembre(m) {
  const zone = el('div', 'adm-membre-detail');
  const info = el('div');
  zone.append(info);
  const dire = (t, ok) => message(t, ok ? 'ok' : 'erreur');
  const d = membres.details[m.id];
  if (!d) {
    info.append(el('p', 'adm-aide', 'Chargement…'));
    appelerMembres('get_member_details', { user_id: m.id })
      .then((r) => { membres.details[m.id] = r; afficherMembres(); })
      .catch((e) => { info.replaceChildren(el('p', 'adm-erreur', e.message)); });
  } else {
    const p = d.profile || m;
    const lignes = [
      ['Adresse', [p.street_address, [p.postal_code, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
      ['Facture', p.invoice_method === 'papier' ? 'Papier' : p.invoice_method ? 'Par mail' : ''],
      ['Droit à l\'image', p.image_rights === true ? 'Oui' : p.image_rights === false ? 'Non' : ''],
    ].filter(([, v]) => v);
    const dl = el('dl', 'adm-dl');
    lignes.forEach(([k, v]) => { const dv = el('div'); dv.append(el('dt', null, k), el('dd', null, v)); dl.append(dv); });
    info.append(dl);
    (d.dogs || []).forEach((g) => {
      const t = [g.name, g.breed, g.birth_year ? `né en ${g.birth_year}` : '', g.chip_number ? `puce ${g.chip_number}` : ''].filter(Boolean).join(' · ');
      info.append(el('p', 'adm-chien', t));
    });
    if (p.admin_notes) info.append(el('p', 'adm-cours-note', p.admin_notes));
  }

  // Statut : membre du club (cotisation) ou externe (espace seulement).
  const fs = el('form', 'adm-form');
  const choix = document.createElement('select');
  [['member', 'Membre du club'], ['external', 'Externe (espace seulement)']].forEach(([v, t]) => {
    const o = document.createElement('option'); o.value = v; o.textContent = t; choix.append(o);
  });
  choix.value = m.user_type === 'member' ? 'member' : 'external';
  const bStatut = el('button', 'adm-btn adm-btn-clair', 'Enregistrer le statut'); bStatut.type = 'submit';
  fs.append(champ('Statut', choix, 'Ça ne change que l\'étiquette et les listes : ni facture, ni premium, ni mail envoyé.'), bStatut);
  fs.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (choix.value === (m.user_type === 'member' ? 'member' : 'external')) { dire('Le statut est déjà celui-là.', true); return; }
    bStatut.disabled = true;
    try {
      await appelerMembres('set_user_type', { user_id: m.id, user_type: choix.value });
      dire(`${m.full_name || m.email} est maintenant ${choix.value === 'member' ? 'membre du club' : 'externe'}.`, true);
      await chargerMembres();
    } catch (e2) { dire(e2.message, false); bStatut.disabled = false; }
  });
  zone.append(fs);

  // Fin d'adhésion programmée (seulement pour un membre du club).
  if (m.user_type === 'member') {
    const ff = el('form', 'adm-form');
    const finAnnee = `${new Date().getFullYear()}-12-31`;
    const jour = entree('date', m.member_until || finAnnee);
    const aide = el('span', 'adm-aide');
    const majAide = () => { aide.textContent = jour.value ? `Passe en externe le ${fmtJour(lendemain(jour.value))}, automatiquement. Aucun mail n'est envoyé.` : ''; };
    jour.addEventListener('input', majAide); majAide();
    const l = champ('Membre du club jusqu\'au', jour); l.append(aide);
    const bFin = el('button', 'adm-btn adm-btn-clair', m.member_until ? 'Changer la date de fin' : 'Programmer la fin d\'adhésion'); bFin.type = 'submit';
    ff.append(l, bFin);
    if (m.member_until) {
      const bAnnuler = el('button', 'adm-btn adm-btn-clair', 'Annuler la fin d\'adhésion'); bAnnuler.type = 'button';
      bAnnuler.addEventListener('click', async () => {
        bAnnuler.disabled = true;
        try { await appelerMembres('set_member_until', { user_id: m.id, member_until: null }); dire(`${m.full_name || m.email} reste membre du club.`, true); await chargerMembres(); } catch (e) { dire(e.message, false); bAnnuler.disabled = false; }
      });
      ff.append(bAnnuler);
    }
    ff.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!jour.value) return;
      if (jour.value < new Date().toISOString().slice(0, 10)) { dire('Cette date est déjà passée : utilise plutôt le menu Statut pour la passer en externe tout de suite.', false); return; }
      bFin.disabled = true;
      try {
        await appelerMembres('set_member_until', { user_id: m.id, member_until: jour.value });
        dire(`${m.full_name || m.email} reste membre jusqu'au ${fmtJour(new Date(`${jour.value}T12:00:00`))}, puis passe en externe.`, true);
        await chargerMembres();
      } catch (e2) { dire(e2.message, false); bFin.disabled = false; }
    });
    zone.append(ff);
  }

  // Premium offert (accès à la bibliothèque, sans paiement).
  const f = el('form', 'adm-form');
  const defaut = new Date(); defaut.setFullYear(defaut.getFullYear() + 1);
  const jusqu = entree('date', premiumActif(m) ? versChampDate(m.premium_until) : versChampDate(defaut.toISOString()));
  const bOffrir = el('button', 'adm-btn', premiumActif(m) ? 'Changer la date du premium' : 'Offrir le premium'); bOffrir.type = 'submit';
  f.append(champ('Premium offert jusqu\'au', jusqu, 'Donne l\'accès aux fiches pratiques et aux articles de fond de l\'espace, sans paiement.'), bOffrir);
  const abonnementStripe = m.stripe_subscription_id && !m.premium_cancel_at && premiumActif(m);
  if (abonnementStripe) f.append(el('p', 'adm-aide', 'Attention : cette personne a un abonnement payant en cours. Changer la date ici ne touche pas à son abonnement Stripe.'));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!jusqu.value) return;
    bOffrir.disabled = true;
    try {
      await appelerMembres('set_premium', { user_id: m.id, premium_until: finDeJournee(jusqu.value) });
      dire(`Premium de ${m.full_name || m.email} actif jusqu'au ${fmtDate(finDeJournee(jusqu.value))}.`, true);
      await chargerMembres();
    } catch (e2) { dire(e2.message, false); bOffrir.disabled = false; }
  });
  zone.append(f);

  const actions = el('div', 'adm-actions');
  if (premiumActif(m) && !abonnementStripe) {
    const bRetirer = el('button', 'adm-btn adm-btn-clair', 'Retirer le premium'); bRetirer.type = 'button';
    bRetirer.addEventListener('click', async () => {
      if (!window.confirm(`Retirer le premium de ${m.full_name || m.email} ? L'accès à la bibliothèque s'arrête tout de suite.`)) return;
      bRetirer.disabled = true;
      try { await appelerMembres('set_premium', { user_id: m.id, premium_until: null }); dire('Premium retiré.', true); await chargerMembres(); } catch (e) { dire(e.message, false); bRetirer.disabled = false; }
    });
    actions.append(bRetirer);
  }
  if (m.role !== 'admin') {
    const bSuppr = el('button', 'adm-btn adm-btn-clair adm-btn-danger', 'Supprimer le compte'); bSuppr.type = 'button';
    bSuppr.addEventListener('click', async () => {
      if (abonnementStripe) { dire('Cette personne a un abonnement payant en cours : résilie-le d\'abord (Stripe), sinon elle continuera d\'être prélevée.', false); return; }
      const nom = (m.full_name || m.email || '').trim();
      if (!window.confirm(`Supprimer définitivement le compte de ${nom} ?\n\nSont effacés : son compte et sa connexion, son profil, ses chiens, ses demandes de cours privés et son historique de cotisations dans la base. Les factures du Google Sheets et du Drive ne sont pas touchées.\n\nC'est irréversible.`)) return;
      const saisi = window.prompt(`Pour confirmer, retape exactement :\n\n${nom}`);
      if (saisi === null) return;
      if (saisi.trim() !== nom) { dire('Texte différent : rien n\'a été supprimé.', false); return; }
      bSuppr.disabled = true;
      try {
        await appelerMembres('delete_member', { user_id: m.id });
        membres.ouvert = null; delete membres.details[m.id];
        dire(`Compte de ${nom} supprimé.`, true);
        await chargerMembres();
      } catch (e) { dire(`Suppression impossible : ${e.message}`, false); bSuppr.disabled = false; }
    });
    actions.append(bSuppr);
  }
  zone.append(actions);
  return zone;
}

verifier();
