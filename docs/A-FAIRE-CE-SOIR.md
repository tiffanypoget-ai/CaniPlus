# Ce soir, dans l'ordre (dimanche 29 novembre 2026)

Sur un ordinateur. Compte environ une heure en tout. Coche au fur et à mesure.

---

## 1. Le test des adhésions (15 min)

- [ ] Ouvre une **fenêtre de navigation privée** (Ctrl+Maj+N), va sur **caniplus.ch/adhesion**.
- [ ] Remplis : nom `Test`, prénom `Léa`, email = ton Gmail avec **+test** avant le @ (ex. `prenom+test@gmail.com`), **deux chiens** `Rio` et `Nala`, facture **par mail**, n'importe quel PDF comme attestation RC. Envoie.
- [ ] Dans ta fenêtre **normale** : caniplus.ch/admin > **Adhésions** > **Valider** sur Léa Test. Attends quelques secondes.
- [ ] Vérifie :
  - le fichier « Réinscriptions CaniPlus 2027 » : une ligne « Test Léa » en bas de *Réinscriptions 2027*, une facture **C2027-033** à **CHF 350** dans *Paiements 2027* ;
  - ta boîte Gmail : « Ton adhésion CaniPlus est confirmée » et « CaniPlus, cotisation 2027 (facture C2027-033) » avec le PDF ;
  - le QR du PDF dans ton app bancaire, **sans payer** : 350 CHF, compte CH78 0900 0000 1692 1863 7, message « Cotisation 2027, C2027-033, Léa Test » ;
  - le PDF dans le dossier Drive des factures 2027.
- [ ] Dans la fenêtre privée, clique « Accéder à mon espace » dans le mail de bienvenue : tu dois pouvoir choisir un mot de passe puis voir la bibliothèque (verrouillée, c'est normal).
- [ ] Écris-moi **« test adhésion fait »**. Je supprime le compte test et les lignes du fichier (je peux écrire dans tes Google Sheets). Toi : mets le PDF test à la corbeille dans le Drive.

## 2. Daniela Bär (2 min, après le test)

- [ ] caniplus.ch/admin > Adhésions > **Valider** Daniela Bär. Sa facture sera la C2027-033 (le numéro se libère quand on efface le test).

## 3. Le rallye (20 min)

- [ ] Dans le fichier « Inscriptions Rallye 2027 » : Extensions > Apps Script, **remplace tout le code** par `docs/apps-script/rallye-2027.gs` (je te l'ai envoyé).
- [ ] À la ligne `const DOSSIER_FACTURES = 'REMPLACER_PAR_ID_DU_DOSSIER';`, colle l'ID du dossier Drive « Factures rallye 2027 » (la fin de son adresse, après `/folders/`). Enregistre.
- [ ] Roue dentée > fuseau horaire **Europe/Zurich**.
- [ ] Exécute **creerJeton**, autorise, garde le jeton (pas de capture d'écran).
- [ ] Déployer > **Gérer les déploiements** > crayon > Version : **Nouvelle version** > Déployer. Copie l'adresse en `/exec`.
- [ ] Supabase > Edge Functions > **Secrets**, ajoute :
  - `RALLYE_SHEETS_WEBHOOK_URL` = l'adresse `/exec`
  - `RALLYE_SHEETS_WEBHOOK_TOKEN` = le jeton
  - `RALLYE_ESSAI_CODE` = un mot de test d'au moins 8 caractères (ex. `essai-rallye-29`)
- [ ] Écris-moi **« rallye prêt »** avec **l'ID du dossier** et **le code d'essai**. Je déploie, puis tu fais une inscription test sur la page rallye avec `?essai=ton-code` à la fin de l'adresse (deux chiens, case bandeau cochée pour un des deux).

## 4. Ce que tu dois valider (je ne mets rien en ligne sans ton accord)

| Branche | Ce que ça change | Urgent ? |
|---|---|---|
| `soirees-prochaine` | La page Soirées annonçait encore la soirée **du 16 novembre** comme prochaine (le bouton menait à une erreur). Elle annonce le **14 décembre** et passe toute seule à la suivante chaque mois. | **Oui** |
| `adhesions-sans-app` | Mails d'adhésion vers le site, fichier des réinscriptions, facture PDF (déjà déployé pour le test, reste la partie site) | Avec le test |
| `rallye-facture-qr` | Rallye : facture QR automatique, plus de TWINT, bandeau zéro déchet. Contient aussi la branche adhésions. | Avant le 5 janvier |
| `lot7-nettoyage` | Pages légales sans l'app (et rallye + Google ajoutés dans la confidentialité), liens vers l'app retirés de 3 mails et des carrousels Instagram | Non |
| `admin-site-5` | Admin du site : créer/supprimer une soirée, onglet **Contenu** (bundles éditoriaux). Après ça, tu n'as plus besoin de l'admin de l'app. | Non |

Pour chacune, je t'envoie les captures avant/après et tu me dis **ok** ou ce qui ne va pas.

## 5. Tes réponses dont j'ai besoin

- [ ] Bouton « **Paiement reçu** » dans l'onglet Rallye de l'admin : je le **garde** (il envoie un mail de confirmation au participant, en plus de « Payé le » dans le fichier) ou je le **retire** ?
- [ ] Bandeaux « Besoin d'espace » : ils resserviront bien d'une année à l'autre ? Tissu recyclé ou faits main ? (si oui, je l'écris)
- [ ] Bundles du lundi : tu voulais « plus d'images » et « plus de fiches que d'articles ». Quelle image manque (couverture du blog, Facebook, Instagram) ?

## 6. Quand tu as 5 minutes (toujours en attente)

- [ ] Supabase > Authentication > URL Configuration > **Site URL** : remplace `https://app.caniplus.ch` par `https://caniplus.ch/espace`, Save.
- [ ] Achat test d'une **fiche à CHF 5** sur caniplus.ch/fiches avec ta carte : mail reçu avec le PDF, CHF 5 sur le Stripe RI, notification de vente.

---

Tiffany Cotting
