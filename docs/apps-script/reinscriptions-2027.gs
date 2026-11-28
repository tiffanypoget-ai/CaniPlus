// Réinscriptions CaniPlus 2027 : ajout automatique d'une adhésion validée.
// -----------------------------------------------------------------------------
// Appelé par la fonction Supabase validate-adhesion quand Tiffany clique
// « Valider » dans caniplus.ch/admin. Ajoute :
//   - une ligne membre dans « Réinscriptions 2027 » (A à H, J, K ; I reste la
//     formule de cotisation) ;
//   - une facture C2027-NNN dans « Paiements 2027 », avec le statut recopié
//     de la dernière facture qui porte une formule.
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
    if (!attendu || d.token !== attendu) return json({ ok: false, error: 'jeton' });

    // Second appel de validate-adhesion : dépôt du PDF de la facture.
    if (d.action === 'pdf') return json(deposerPdf(d));

    const ss = SpreadsheetApp.getActive();
    const reins = ss.getSheetByName(ONGLET_MEMBRES);
    const paie = ss.getSheetByName(ONGLET_PAIEMENTS);

    // Pas de doublon : l'email en H, ou dans la remarque pour une facture papier.
    const email = String(d.email || '').trim().toLowerCase();
    const derniere = Math.max(reins.getLastRow(), PREMIERE_LIGNE_MEMBRES);
    const existants = reins.getRange(PREMIERE_LIGNE_MEMBRES, 8, derniere - PREMIERE_LIGNE_MEMBRES + 1, 4).getValues();
    if (email && existants.some((r) => String(r[0]).trim().toLowerCase() === email
        || String(r[3]).toLowerCase().indexOf(email) !== -1)) {
      return json({ ok: true, statut: 'doublon' });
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
    // Statut : la formule de la dernière facture qui en a une (C2027-013,
    // annulée, porte du texte), recopiée en relatif sur la nouvelle ligne,
    // avec l'échéance de cette facture à la place du 31.12.2026. Si la
    // formule existante n'a pas de DATE(...), on pose la formule de base.
    const dateEch = 'DATE(' + Utilities.formatDate(echeance, tz, 'yyyy,M,d') + ')';
    const statuts = paie.getRange(PREMIERE_LIGNE_FACTURES, 7, Math.max(lp - PREMIERE_LIGNE_FACTURES, 1), 1).getFormulasR1C1().flat();
    const formule = statuts.filter(Boolean).pop();
    if (formule && /DATE\([^)]*\)/.test(formule)) {
      paie.getRange(lp, 7).setFormulaR1C1(formule.replace(/DATE\([^)]*\)/, dateEch));
    } else {
      paie.getRange(lp, 7).setFormula('=IF(F' + lp + '<>"","Payé",IF(TODAY()>' + dateEch + ',"En retard","En attente"))');
    }

    return json({ ok: true, statut: 'ajoute', ligne, ligneFacture: lp, facture: numero, montant, echeance: echTxt });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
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
