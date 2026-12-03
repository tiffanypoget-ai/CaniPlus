// Réinscriptions CaniPlus 2027 : ajout automatique d'une adhésion validée.
// -----------------------------------------------------------------------------
// Appelé par la fonction Supabase validate-adhesion quand Tiffany clique
// « Valider » dans caniplus.ch/admin. Ajoute :
//   - une ligne membre dans « Réinscriptions 2027 » (A à H, J, K ; I reste la
//     formule de cotisation) ;
//   - une facture C2027-NNN dans « Paiements 2027 », avec le statut recopié
//     de la dernière facture qui porte une formule.
// Depuis le 02.12.2026, deux actions de plus :
//   - check  : cherche une facture 2027 existante (email ou nom), sans rien
//              écrire. L'admin l'appelle pour chaque demande en attente.
//   - compte : note « Compte site créé le JJ.MM.AAAA » à la fin de la colonne K
//              de la ligne du membre, sans toucher aux autres colonnes.
// Depuis le 03.12.2026, une troisième :
//   - facture : les données d'une facture 2027 (numéro, nom, chiens, montant,
//              statut, date, échéance, payée le) pour « Ma cotisation 2027 »
//              dans caniplus.ch/espace. Recherche par numéro ou par email
//              seulement (jamais par le nom : on ne montre pas la facture
//              d'un homonyme). Lecture seule.
// Ces actions envoient le jeton dans « jeton » (pas « token ») : une
// ancienne version du script les refuse donc au lieu de les prendre pour un
// ajout. Et l'ajout refuse maintenant aussi un membre reconnu par son nom.
//
// Installation (une seule fois) :
//   1. Dans le fichier : Extensions > Apps Script, coller ce code, enregistrer.
//   2. Choisir la fonction creerJeton dans la barre du haut, cliquer Exécuter,
//      autoriser. Le jeton s'affiche dans le journal d'exécution : le copier
//      dans le secret Supabase SHEETS_WEBHOOK_TOKEN (jamais dans un chat).
//   3. Lancer une fois elargirResume (totaux de Paiements jusqu'à la ligne 500).
//   4. Paramètres du projet (roue dentée) : fuseau horaire Europe/Zurich.
//   5. Déployer > Nouveau déploiement > Application web,
//      « Exécuter en tant que : Moi », « Accès : Tout le monde ».
//      L'adresse obtenue va dans le secret SHEETS_WEBHOOK_URL.
// -----------------------------------------------------------------------------

const ONGLET_MEMBRES = 'Réinscriptions 2027';
const ONGLET_PAIEMENTS = 'Paiements 2027';
const PREMIERE_LIGNE_MEMBRES = 14;
const DERNIERE_LIGNE_MEMBRES = 86; // lignes 77 à 86 prêtes, formule en I
const PREMIERE_LIGNE_FACTURES = 5;
// Dossier Drive des factures 2027 (les 32 PDF du 23.11.2026).
const DOSSIER_FACTURES = '1QhoWs5OiWqIHYzqrH-IWWJX2ylr_-nsn';

function creerJeton() {
  const jeton = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('TOKEN', jeton);
  Logger.log('Jeton à copier dans SHEETS_WEBHOOK_TOKEN : ' + jeton);
}

// Les totaux du Résumé portaient sur D5:D36 et G5:G36 : la 33e facture
// n'aurait pas été comptée. On élargit chaque formule de J à la ligne 500.
function elargirResume() {
  const paie = SpreadsheetApp.getActive().getSheetByName(ONGLET_PAIEMENTS);
  const plage = paie.getRange('J1:J40');
  const formules = plage.getFormulas();
  let changees = 0;
  const nouvelles = formules.map(([f]) => {
    if (!f) return [f];
    const g = f.replace(/([A-Z]+)5:\1(\d+)/g, (m, col, fin) => (Number(fin) < 500 ? `${col}5:${col}500` : m));
    if (g !== f) changees++;
    return [g];
  });
  nouvelles.forEach(([f], i) => { if (f && f !== formules[i][0]) paie.getRange(i + 1, 10).setFormula(f); });
  Logger.log(changees + ' formule(s) élargie(s).');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    const attendu = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (d.action === 'facture') {
      if (!attendu || d.jeton !== attendu) return json({ ok: false, error: 'jeton' });
      return json(lireFacture(SpreadsheetApp.getActive(), d));
    }
    if (d.action === 'check' || d.action === 'compte') {
      if (!attendu || d.jeton !== attendu) return json({ ok: false, error: 'jeton' });
      const ss0 = SpreadsheetApp.getActive();
      // Plusieurs demandes d'un coup (liste de l'admin) : { demandes: [{ id, email, nom, prenom }] }.
      if (d.action === 'check' && Array.isArray(d.demandes)) {
        const resultats = {};
        d.demandes.slice(0, 100).forEach((x) => { resultats[String(x.id)] = chercherFacture(ss0, x).reponse; });
        return json({ ok: true, resultats });
      }
      const r = chercherFacture(ss0, d);
      if (d.action === 'check') return json(Object.assign({ ok: true }, r.reponse));
      return json(noterCompte(ss0, r, d));
    }
    if (!attendu || d.token !== attendu) return json({ ok: false, error: 'jeton' });

    // Second appel de validate-adhesion : dépôt du PDF de la facture.
    if (d.action === 'pdf') return json(deposerPdf(d));

    const ss = SpreadsheetApp.getActive();
    const reins = ss.getSheetByName(ONGLET_MEMBRES);
    const paie = ss.getSheetByName(ONGLET_PAIEMENTS);

    // Pas de doublon : mêmes règles que l'action check (email ou nom), plus
    // l'email dans la remarque K pour une facture papier.
    const email = String(d.email || '').trim().toLowerCase();
    const deja = chercherFacture(ss, d);
    if (deja.trouve) return json(Object.assign({ ok: true, statut: 'doublon' }, deja.reponse));
    const derniere = Math.max(reins.getLastRow(), PREMIERE_LIGNE_MEMBRES);
    const existants = reins.getRange(PREMIERE_LIGNE_MEMBRES, 8, derniere - PREMIERE_LIGNE_MEMBRES + 1, 4).getValues();
    if (email && existants.some((r) => String(r[3]).toLowerCase().indexOf(email) !== -1)) {
      return json({ ok: true, statut: 'doublon', facture: null });
    }

    const chiens = (d.chiens || []).map((c) => String(c).trim()).filter(Boolean);
    const nb = Math.max(chiens.length, 1);
    // Montant calculé par validate-adhesion (même chiffre que le mail de
    // bienvenue) ; barème plein 2027 s'il manque.
    const bareme = 200 + (nb >= 2 ? 150 : 0) + (nb >= 3 ? (nb - 2) * 100 : 0);
    const montant = Number.isFinite(Number(d.montant)) && Number(d.montant) > 0 ? Number(d.montant) : bareme;
    const papier = d.envoi === 'papier';
    // Échéance : 30 jours après la date de facture (décision du 28.11.2026).
    // Les factures des réinscrits gardent le 31.12.2026.
    const tz = 'Europe/Zurich';
    const date = d.date ? new Date(d.date + 'T12:00:00') : new Date();
    const echeance = new Date(date.getTime() + 30 * 24 * 3600 * 1000);
    const dateTxt = Utilities.formatDate(date, tz, 'dd.MM.yyyy');
    const echTxt = Utilities.formatDate(echeance, tz, 'dd.MM.yyyy');
    const listeChiens = chiens.join(', ');

    // Ligne membre : première ligne vide de A14:A86, sinon une ligne de plus.
    const noms = reins.getRange('A' + PREMIERE_LIGNE_MEMBRES + ':A' + DERNIERE_LIGNE_MEMBRES).getValues().flat();
    let ligne = noms.findIndex((v) => v === '' || v === null);
    if (ligne === -1) {
      reins.insertRowBefore(DERNIERE_LIGNE_MEMBRES);
      reins.getRange('I' + (DERNIERE_LIGNE_MEMBRES - 1)).copyTo(reins.getRange('I' + DERNIERE_LIGNE_MEMBRES));
      ligne = DERNIERE_LIGNE_MEMBRES;
    } else {
      ligne += PREMIERE_LIGNE_MEMBRES;
    }
    // Mise en forme d'une ligne « Oui » existante (couleur verte, formats).
    const reponses = reins.getRange('E' + PREMIERE_LIGNE_MEMBRES + ':E' + (ligne - 1)).getValues().flat();
    const modele = reponses.lastIndexOf('Oui');
    if (modele !== -1) {
      reins.getRange(PREMIERE_LIGNE_MEMBRES + modele, 1, 1, 11)
        .copyTo(reins.getRange(ligne, 1, 1, 11), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    }
    const remarque = 'Nouvelle adhésion via caniplus.ch/adhesion, validée le ' + dateTxt + '. Échéance ' + echTxt + '.'
      + (montant !== bareme ? ' Montant facturé : ' + montant + ' CHF (la colonne I affiche le barème).' : '')
      + (papier ? ' Facture papier' + (d.adresse ? ' : ' + d.adresse : '') + '. Email : ' + d.email + '.' : '');
    reins.getRange(ligne, 1, 1, 8).setValues([[
      d.nom + ' ' + d.prenom, '', '', listeChiens, 'Oui', nb, listeChiens,
      papier ? 'FACTURE PAPIER' : d.email,
    ]]);
    reins.getRange(ligne, 10, 1, 2).setValues([[date, remarque]]);
    reins.getRange(ligne, 10).setNumberFormat('dd.MM.yyyy');

    // Facture : après la dernière ligne non vide de la colonne A.
    const colA = paie.getRange('A' + PREMIERE_LIGNE_FACTURES + ':A' + Math.max(paie.getLastRow(), PREMIERE_LIGNE_FACTURES)).getValues().flat();
    let dernierIndex = -1;
    colA.forEach((v, i) => { if (String(v).trim() !== '') dernierIndex = i; });
    const lp = PREMIERE_LIGNE_FACTURES + dernierIndex + 1;
    const nums = colA.map((v) => String(v).match(/^C2027-(\d+)$/)).filter(Boolean).map((m) => Number(m[1]));
    const numero = 'C2027-' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');

    if (lp > PREMIERE_LIGNE_FACTURES) {
      paie.getRange(lp - 1, 1, 1, 7).copyTo(paie.getRange(lp, 1, 1, 7), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    }
    paie.getRange(lp, 1, 1, 5).setValues([[
      numero, d.prenom + ' ' + d.nom, listeChiens, montant, papier ? 'Poste' : 'Mail : ' + d.email,
    ]]);
    // Statut : « Payé » dès que « Payé le » (F) est rempli, « En retard » après
    // l'échéance de CETTE facture. On écrit toujours la formule complète. Le
    // fichier est en français (fr_FR) : Google y attend des points-virgules
    // entre les arguments, même via setFormula. Corrigé le 30.11.2026 :
    // recopier la formule voisine mélangeait « ; » et « , » et donnait
    // #ERROR! (facture C2027-033).
    const dateEch = 'DATE(' + Utilities.formatDate(echeance, tz, 'yyyy;M;d') + ')';
    paie.getRange(lp, 7).setFormula('=IF(F' + lp + '<>"";"Payé";IF(TODAY()>' + dateEch + ';"En retard";"En attente"))');

    return json({ ok: true, statut: 'ajoute', ligne, ligneFacture: lp, facture: numero, montant, echeance: echTxt });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ─── Facture 2027 déjà là ? ─────────────────────────────────────────────────
// Une demande correspond à une facture si :
//   - son email est dans « Réinscriptions 2027 » (H) ou dans « Paiements 2027 »
//     (E, « Mail : adresse »), sans casse ni espaces ;
//   - ou son nom de famille ET son prénom sont dans « Paiements 2027 » (B),
//     sans casse ni accents, tirets et espaces ignorés. « Carine et Bernard
//     Wehrli » : un seul des prénoms suffit, avec le nom.
// Les factures « Annulée » (G) ne comptent pas.
function sansAccents(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function mots(t) {
  return sansAccents(t).split(/[^a-z0-9]+/).filter((m) => m && m !== 'et');
}
function colle(t) { return mots(t).join(''); }
// Le nom (ou le prénom) est-il dans la liste de mots ? Mot par mot, ou en un
// bloc de mots qui se suivent (« Favrebulle » = « Favre-Bulle »).
function contient(liste, cherche) {
  const m = mots(cherche);
  if (!m.length) return false;
  if (m.every((x) => liste.indexOf(x) !== -1)) return true;
  const bloc = m.join('');
  for (let i = 0; i < liste.length; i++) {
    let acc = '';
    for (let j = i; j < liste.length && acc.length < bloc.length; j++) {
      acc += liste[j];
      if (acc === bloc) return true;
    }
  }
  return false;
}
function memeNom(cellule, nom, prenom) {
  if (!colle(nom) || !colle(prenom)) return false;
  const liste = mots(cellule);
  return contient(liste, nom) && contient(liste, prenom);
}
function montantNombre(v) {
  const n = Number(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function chercherFacture(ss, d) {
  const email = String(d.email || '').replace(/\s+/g, '').toLowerCase();
  const nom = String(d.nom || '');
  const prenom = String(d.prenom || '');
  const reins = ss.getSheetByName(ONGLET_MEMBRES);
  const paie = ss.getSheetByName(ONGLET_PAIEMENTS);

  // Paiements 2027 : A numéro, B nom, D montant, E envoi, G statut.
  const lastP = Math.max(paie.getLastRow(), PREMIERE_LIGNE_FACTURES);
  const factures = paie.getRange(PREMIERE_LIGNE_FACTURES, 1, lastP - PREMIERE_LIGNE_FACTURES + 1, 7).getValues();
  let facture = null;
  let raison = null;
  factures.forEach((r, i) => {
    if (facture || !/^C2027-\d+$/.test(String(r[0]).trim())) return;
    if (String(r[6]).trim().toLowerCase().indexOf('annul') === 0) return;
    const mail = String(r[4]).replace(/^\s*mail\s*:\s*/i, '').replace(/\s+/g, '').toLowerCase();
    const parMail = email && mail === email;
    const parNom = memeNom(r[1], nom, prenom);
    if (parMail || parNom) {
      facture = { ligne: PREMIERE_LIGNE_FACTURES + i, numero: String(r[0]).trim(), nom: String(r[1]),
        email: mail.indexOf('@') !== -1 ? mail : '', montant: montantNombre(r[3]), statut: String(r[6]).trim() };
      raison = parMail ? 'email' : 'nom';
    }
  });

  // Réinscriptions 2027 : A nom (« Nom Prénom »), H email pour la facture.
  const lastR = Math.max(reins.getLastRow(), PREMIERE_LIGNE_MEMBRES);
  const membres = reins.getRange(PREMIERE_LIGNE_MEMBRES, 1, lastR - PREMIERE_LIGNE_MEMBRES + 1, 8).getValues();
  let ligneMembre = null;
  const emails = [email, facture && facture.email].filter(Boolean);
  membres.forEach((r, i) => {
    if (ligneMembre) return;
    const h = String(r[7]).replace(/\s+/g, '').toLowerCase();
    if (h && emails.indexOf(h) !== -1) ligneMembre = PREMIERE_LIGNE_MEMBRES + i;
  });
  if (!ligneMembre && facture) {
    // Facture trouvée par le nom : la ligne membre qui porte le même nom.
    membres.forEach((r, i) => {
      if (!ligneMembre && String(r[4]).trim() === 'Oui' && memeNom(r[0], nom, prenom)) ligneMembre = PREMIERE_LIGNE_MEMBRES + i;
    });
  }
  if (!raison && ligneMembre) raison = 'email';

  const trouve = !!(facture || ligneMembre);
  const reponse = facture
    ? { facture: facture.numero, montant: facture.montant, statut: facture.statut, nom: facture.nom, par: raison, ligneMembre }
    : { facture: null, ligneMembre: ligneMembre || null, par: ligneMembre ? raison : null };
  return { trouve, facture, ligneMembre, reponse };
}

// Colonne K de la ligne du membre : on ajoute une phrase à la fin, sans rien
// effacer. Jamais deux fois la même date.
function noterCompte(ss, r, d) {
  if (!r.ligneMembre) return { ok: true, statut: 'pas_de_ligne' };
  const reins = ss.getSheetByName(ONGLET_MEMBRES);
  const cellule = reins.getRange(r.ligneMembre, 11);
  const date = Utilities.formatDate(d.date ? new Date(d.date + 'T12:00:00') : new Date(), 'Europe/Zurich', 'dd.MM.yyyy');
  const phrase = 'Compte site créé le ' + date + '.';
  const avant = String(cellule.getValue() || '').trim();
  if (avant.indexOf(phrase) !== -1) return { ok: true, statut: 'deja_note', ligne: r.ligneMembre };
  cellule.setValue(avant ? avant + ' ' + phrase : phrase);
  return { ok: true, statut: 'note', ligne: r.ligneMembre };
}

// ─── Une facture 2027, pour l'espace membre ─────────────────────────────────
// Numéro (s'il est connu par le site) ou email du compte. Les factures du
// 23.11.2026 portent cette date et l'échéance du 31.12.2026 ; celles du site
// ont leur date en J et « Échéance JJ.MM.AAAA » dans la remarque K.
function lireFacture(ss, d) {
  const email = String(d.email || '').replace(/\s+/g, '').toLowerCase();
  const numero = String(d.numero || '').trim();
  const reins = ss.getSheetByName(ONGLET_MEMBRES);
  const paie = ss.getSheetByName(ONGLET_PAIEMENTS);
  const lastP = Math.max(paie.getLastRow(), PREMIERE_LIGNE_FACTURES);
  const lignes = paie.getRange(PREMIERE_LIGNE_FACTURES, 1, lastP - PREMIERE_LIGNE_FACTURES + 1, 7).getValues();
  const mailDe = (r) => String(r[4]).replace(/^\s*mail\s*:\s*/i, '').replace(/\s+/g, '').toLowerCase();
  const valide = (r) => /^C2027-\d+$/.test(String(r[0]).trim()) && String(r[6]).trim().toLowerCase().indexOf('annul') !== 0;
  let r = null;
  if (numero) {
    const memes = lignes.filter((x) => valide(x) && String(x[0]).trim() === numero);
    r = memes.length === 1 ? memes[0] : (memes.find((x) => email && mailDe(x) === email) || null);
  }
  if (!r && email) r = lignes.find((x) => valide(x) && mailDe(x) === email) || null;
  if (!r) return { ok: true, facture: null };

  const tz = 'Europe/Zurich';
  const fmt = (v) => (v instanceof Date ? Utilities.formatDate(v, tz, 'dd.MM.yyyy') : String(v || '').trim());
  // Ligne membre : même email en H, pour la date (J) et l'échéance (K).
  const lastR = Math.max(reins.getLastRow(), PREMIERE_LIGNE_MEMBRES);
  const membres = reins.getRange(PREMIERE_LIGNE_MEMBRES, 1, lastR - PREMIERE_LIGNE_MEMBRES + 1, 11).getValues();
  const mail = mailDe(r);
  const m = mail.indexOf('@') !== -1 ? membres.find((x) => String(x[7]).replace(/\s+/g, '').toLowerCase() === mail) : null;
  const ech = m ? String(m[10]).match(/Échéance (\d{2}\.\d{2}\.\d{4})/) : null;
  return {
    ok: true,
    facture: String(r[0]).trim(),
    nom: String(r[1]).trim(),
    chiens: String(r[2]).split(',').map((c) => c.trim()).filter(Boolean),
    montant: montantNombre(r[3]),
    payeLe: fmt(r[5]),
    statut: String(r[6]).trim(),
    date: ech && m ? fmt(m[9]) : '23.11.2026',
    echeance: ech ? ech[1] : '31.12.2026',
  };
}

// Range le PDF dans le dossier des factures, sous le même nom que les autres :
// « Facture C2027-033 - Prénom Nom.pdf ». Ne remplace jamais un fichier
// existant du même nom.
function deposerPdf(d) {
  if (!/^C2027-\d{3}$/.test(String(d.facture || '')) || !d.pdf) return { ok: false, error: 'pdf ou numéro manquant' };
  const nom = 'Facture ' + d.facture + ' - ' + String(d.nom || '').replace(/[\\/:*?"<>|]/g, '') + '.pdf';
  const dossier = DriveApp.getFolderById(DOSSIER_FACTURES);
  if (dossier.getFilesByName(nom).hasNext()) return { ok: true, statut: 'deja_la', nom };
  const fichier = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(d.pdf), 'application/pdf', nom));
  return { ok: true, statut: 'depose', nom, id: fichier.getId() };
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
