// Inscriptions Rallye 2027 : ajout automatique d'une inscription du site.
// -----------------------------------------------------------------------------
// Appelé par la fonction Supabase rallye-inscription à chaque inscription.
// Ajoute une ligne dans l'onglet « Inscriptions » (en-têtes ligne 5, données
// dès la ligne 6) avec un numéro de facture R2027-NNN et l'échéance
// (14 jours après l'inscription, au plus tard le 12 mars 2027). Ce numéro et
// cette échéance font foi : la facture PDF les reprend.
// Second appel (action « pdf ») : range la facture dans le dossier Drive.
//
// Installation (une seule fois) :
//   1. Dans le fichier : Extensions > Apps Script, remplacer tout le code par
//      celui-ci, enregistrer.
//   2. DOSSIER_FACTURES ci-dessous contient déjà l'ID du dossier Drive
//      « Factures rallye 2027 » (rien à changer).
//   3. Paramètres du projet : fuseau horaire Europe/Zurich.
//   4. Exécuter creerJeton, autoriser. Le jeton s'affiche dans le journal :
//      le copier dans le secret Supabase RALLYE_SHEETS_WEBHOOK_TOKEN.
//   5. Déployer > Gérer les déploiements > crayon > Version : Nouvelle version
//      > Déployer. L'adresse /exec ne change pas. (Premier déploiement :
//      Nouveau déploiement > Application web, « Moi », « Tout le monde ».)
// -----------------------------------------------------------------------------

const ONGLET = 'Inscriptions';
const PREMIERE_LIGNE = 6;
const DOSSIER_FACTURES = '18MFXe3W-5Ajl4Bf2RmIj2yIdODvVM4QQ'; // « Factures rallye 2027 », créé le 30.11.2026
const ECHEANCE_JOURS = 14;
const ECHEANCE_MAX = '2027-03-12';

function creerJeton() {
  const jeton = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('TOKEN', jeton);
  Logger.log('Jeton à copier dans RALLYE_SHEETS_WEBHOOK_TOKEN : ' + jeton);
}

const cleChiens = (liste) => (liste || []).map((c) => String(c).trim().toLowerCase()).filter(Boolean).sort().join('|');

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    const attendu = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!attendu || d.token !== attendu) return json({ ok: false, error: 'jeton' });
    if (d.action === 'pdf') return json(deposerPdf(d));

    const feuille = SpreadsheetApp.getActive().getSheetByName(ONGLET);
    const tz = 'Europe/Zurich';
    const derniere = Math.max(feuille.getLastRow(), PREMIERE_LIGNE - 1);
    const existantes = derniere >= PREMIERE_LIGNE
      ? feuille.getRange(PREMIERE_LIGNE, 1, derniere - PREMIERE_LIGNE + 1, 14).getValues()
      : [];

    // Doublon : même email et mêmes chiens déjà inscrits.
    const chiens = (d.chiens || []).map((c) => String(c).trim()).filter(Boolean);
    const email = String(d.email || '').trim().toLowerCase();
    const cle = cleChiens(chiens);
    const deja = existantes.find((r) => String(r[4]).trim().toLowerCase() === email
      && cleChiens(String(r[7]).split(',')) === cle);
    if (email && deja) return json({ ok: true, statut: 'doublon', facture: String(deja[0]) });

    // Numéro : le plus grand R2027-NNN + 1. Ligne : après la dernière remplie.
    let dernierIndex = -1;
    const nums = [];
    existantes.forEach((r, i) => {
      if (String(r[0]).trim() !== '') dernierIndex = i;
      const m = String(r[0]).match(/^R2027-(\d+)$/);
      if (m) nums.push(Number(m[1]));
    });
    const numero = 'R2027-' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
    const ligne = PREMIERE_LIGNE + dernierIndex + 1;

    const date = d.date ? new Date(d.date + 'T12:00:00') : new Date();
    let echeance = new Date(date.getTime() + ECHEANCE_JOURS * 24 * 3600 * 1000);
    const max = new Date(ECHEANCE_MAX + 'T12:00:00');
    if (echeance > max) echeance = max;
    const echTxt = Utilities.formatDate(echeance, tz, 'dd.MM.yyyy');
    const montant = Number(d.montant) > 0 ? Number(d.montant) : 20 * Math.max(chiens.length, 1);

    if (ligne > PREMIERE_LIGNE) {
      feuille.getRange(ligne - 1, 1, 1, 14).copyTo(feuille.getRange(ligne, 1, 1, 14), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    }
    feuille.getRange(ligne, 1, 1, 11).setValues([[
      numero, date, d.nom || '', d.prenom || '', d.email || '', d.telephone || '',
      chiens.length, chiens.join(', '), d.parcours || '', montant, echeance,
    ]]);
    feuille.getRange(ligne, 2).setNumberFormat('dd.MM.yyyy');
    feuille.getRange(ligne, 11).setNumberFormat('dd.MM.yyyy');
    // Statut : « Payé » dès que « Payé le » (L) est rempli, « En retard » après
    // l'échéance (K). Le fichier est en français (fr_FR) : Google y attend des
    // points-virgules entre les arguments, même via setFormula (constaté le
    // 30.11.2026, les virgules donnaient #ERROR!).
    feuille.getRange(ligne, 13).setFormula(
      '=IF(L' + ligne + '<>"";"Payé";IF(TODAY()>K' + ligne + ';"En retard";"En attente"))');
    if (d.remarque) feuille.getRange(ligne, 14).setValue(String(d.remarque));

    return json({ ok: true, statut: 'ajoute', ligne, facture: numero, montant, echeance: echTxt });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Range le PDF dans le dossier des factures du rallye :
// « Facture R2027-001 - Prénom Nom.pdf ». Ne remplace jamais un fichier.
function deposerPdf(d) {
  if (!/^R2027-\d{3}$/.test(String(d.facture || '')) || !d.pdf) return { ok: false, error: 'pdf ou numéro manquant' };
  const nom = 'Facture ' + d.facture + ' - ' + String(d.nom || '').replace(/[\\/:*?"<>|]/g, '') + '.pdf';
  const dossier = DriveApp.getFolderById(DOSSIER_FACTURES);
  if (dossier.getFilesByName(nom).hasNext()) return { ok: true, statut: 'deja_la', nom };
  const fichier = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(d.pdf), 'application/pdf', nom));
  return { ok: true, statut: 'depose', nom, id: fichier.getId() };
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
