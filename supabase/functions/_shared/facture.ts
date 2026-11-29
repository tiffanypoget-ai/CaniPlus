// supabase/functions/_shared/facture.ts
// -----------------------------------------------------------------------------
// Facture PDF du club avec bulletin QR suisse. Reprend le modèle des factures
// de cotisation envoyées aux réinscrits le 23.11.2026 (« Facture C2027-001 -
// Vanessa Andrey.pdf ») : en-tête du club, destinataire, lieu et date, numéro,
// intitulé, tableau Désignation / Montant, phrase d'échéance, signature,
// bulletin QR en bas de page.
// Utilisée par validate-adhesion (cotisation 2027, C2027-NNN) et par
// rallye-inscription (rallye 2027, R2027-NNN) : seuls changent l'intitulé, les
// lignes, le numéro, le message de paiement et l'échéance.
//
// PDFDocument (pdfkit) et SwissQRBill (swissqrbill/pdf) sont passés en
// paramètre : la même fonction tourne dans l'edge function (imports npm:) et
// dans les tests locaux (Node).
// -----------------------------------------------------------------------------

export const CLUB = {
  account: 'CH7809000000169218637',
  creditor: {
    name: 'Club canin de Ballaigues, CaniPlus',
    address: 'Chez Thouny 6',
    zip: 1338,
    city: 'Ballaigues',
    country: 'CH',
  },
  contact: 'info@caniplus.ch · +41 79 123 89 39',
  signature: 'Tiffany Cotting, présidente',
};

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** « 28 décembre 2026 » à partir de « 28.12.2026 » ou d'une Date. */
export function dateLongue(d: string | Date): string {
  if (typeof d === 'string') {
    const m = d.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (m) return `${Number(m[1])} ${MOIS[Number(m[2]) - 1]} ${m[3]}`;
    d = new Date(d);
  }
  const p = new Intl.DateTimeFormat('fr-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'numeric', year: 'numeric' })
    .formatToParts(d).reduce((o: Record<string, string>, x) => { o[x.type] = x.value; return o; }, {});
  return `${Number(p.day)} ${MOIS[Number(p.month) - 1]} ${p.year}`;
}

const rang = (i: number) => (i === 0 ? '1er' : `${i + 1}e`);

/** Lignes de la facture, au barème 2027 par foyer (moitié prix si demi). */
export function lignesCotisation(chiens: string[], demi: boolean): { designation: string; montant: number }[] {
  const noms = chiens.length ? chiens : [''];
  const f = demi ? 0.5 : 1;
  return noms.map((nom, i) => ({
    designation: `Cotisation 2027, ${rang(i)} chien${nom ? ` : ${nom}` : ''}${demi ? ' (demi-tarif)' : ''}`,
    montant: (i === 0 ? 200 : i === 1 ? 150 : 100) * f,
  }));
}

/** Lignes d'inscription au rallye : un chien par ligne, prix fixe. */
export function lignesRallye(chiens: string[], prix: number): { designation: string; montant: number }[] {
  return chiens.map((nom) => ({ designation: `Inscription rallye 2027, chien : ${nom}`, montant: prix }));
}

export interface DonneesFacture {
  numero: string;          // C2027-033, R2027-001
  nom: string;             // « Prénom Nom »
  adresse?: string | null; // seulement pour une facture papier
  intitule: string;        // ligne sous le numéro
  lignes: { designation: string; montant: number }[];
  montant: number;         // doit égaler la somme des lignes
  message: string;         // message du bulletin QR
  date: Date;              // date de facture
  echeance: string;        // « 28.12.2026 », renvoyée par le fichier
  logo?: Uint8Array | null;
}

export async function facturePdf(
  // deno-lint-ignore no-explicit-any
  deps: { PDFDocument: any; SwissQRBill: any },
  d: DonneesFacture,
): Promise<Uint8Array> {
  const lignes = d.lignes;
  const total = lignes.reduce((s, l) => s + l.montant, 0);
  if (Math.abs(total - d.montant) > 0.001) throw new Error(`montant incohérent (${d.montant} / ${total})`);

  const pdf = new deps.PDFDocument({ size: 'A4', margin: 56, info: { Title: `Facture ${d.numero}`, Author: CLUB.creditor.name } });
  const morceaux: Uint8Array[] = [];
  pdf.on('data', (c: Uint8Array) => morceaux.push(c));
  const fini = new Promise((r) => pdf.on('end', r));

  const gauche = 56;
  const largeur = 595.28 - 2 * gauche;
  const gris = '#555555';
  const encre = '#1F1F20';

  // En-tête : logo et coordonnées du club
  let y = 48;
  if (d.logo) {
    // pdfkit veut un Buffer ou un ArrayBuffer, pas un Uint8Array (Deno).
    try { pdf.image(d.logo.slice().buffer, gauche, y, { height: 54 }); } catch (_e) { /* logo illisible : on continue sans */ }
  }
  pdf.font('Helvetica-Bold').fontSize(10).fillColor(encre)
    .text(CLUB.creditor.name, gauche, y + 4, { width: largeur, align: 'right' });
  pdf.font('Helvetica').fontSize(9).fillColor(gris)
    .text(`${CLUB.creditor.address}, ${CLUB.creditor.zip} ${CLUB.creditor.city}`, { width: largeur, align: 'right' })
    .text(CLUB.contact, { width: largeur, align: 'right' });

  // Destinataire
  y = 140;
  pdf.font('Helvetica').fontSize(11).fillColor(encre).text(d.nom, gauche + 280, y, { width: largeur - 280 });
  if (d.adresse) pdf.text(d.adresse, { width: largeur - 280 });

  // Lieu, date, numéro
  y = 210;
  pdf.fontSize(10).fillColor(gris).text(`Ballaigues, le ${dateLongue(d.date)}`, gauche, y);
  pdf.moveDown(1.2).font('Helvetica-Bold').fontSize(16).fillColor(encre).text(`Facture ${d.numero}`);
  pdf.moveDown(0.2).font('Helvetica').fontSize(11).fillColor(gris).text(d.intitule, { width: largeur });

  // Tableau
  y = pdf.y + 18;
  const colMontant = gauche + largeur - 110;
  pdf.font('Helvetica-Bold').fontSize(10).fillColor(encre)
    .text('Désignation', gauche, y).text('Montant (CHF)', colMontant, y, { width: 110, align: 'right' });
  y += 16;
  pdf.moveTo(gauche, y).lineTo(gauche + largeur, y).lineWidth(0.8).strokeColor(encre).stroke();
  y += 8;
  pdf.font('Helvetica').fontSize(10);
  for (const l of lignes) {
    pdf.text(l.designation, gauche, y, { width: largeur - 130 }).text(l.montant.toFixed(2), colMontant, y, { width: 110, align: 'right' });
    y += 18;
  }
  pdf.moveTo(gauche, y).lineTo(gauche + largeur, y).lineWidth(0.5).strokeColor('#BBBBBB').stroke();
  y += 8;
  pdf.font('Helvetica-Bold').text('Total', gauche, y).text(total.toFixed(2), colMontant, y, { width: 110, align: 'right' });

  // Paiement et signature
  y += 34;
  pdf.font('Helvetica').fontSize(10).fillColor(encre).text(
    `Merci de régler ce montant d'ici au ${dateLongue(d.echeance)} avec le bulletin QR ci-dessous (app bancaire ou guichet postal). Merci d'indiquer le numéro de facture.`,
    gauche, y, { width: largeur, lineGap: 2 },
  );
  pdf.moveDown(1).text('Merci et à bientôt sur le terrain !');
  pdf.moveDown(1).text(CLUB.signature);

  // Bulletin QR, débiteur vide comme sur les factures du 23.11.2026. Message
  // avec numéro et nom (choix de Tiffany du 28.11.2026), pour le relevé.
  new deps.SwissQRBill({
    currency: 'CHF',
    amount: total,
    creditor: { account: CLUB.account, ...CLUB.creditor },
    message: d.message.slice(0, 140),
  }, { language: 'FR' }).attachTo(pdf);

  pdf.end();
  await fini;
  const taille = morceaux.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(taille);
  let o = 0;
  for (const c of morceaux) { out.set(c, o); o += c.length; }
  return out;
}
