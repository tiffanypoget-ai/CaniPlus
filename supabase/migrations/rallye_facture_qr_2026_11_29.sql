-- Rallye 2027 : facture QR envoyée toute seule, plus de rubans (29.11.2026).
--
-- Les rubans jaune et bleu disparaissent (bandeau « Besoin d'espace » proposé
-- à l'accueil, hors inscription). La colonne reste pour l'historique, mais
-- n'est plus obligatoire : les nouvelles inscriptions la laissent vide. La
-- contrainte CHECK (jaune ou bleu) accepte déjà NULL.
--
-- Le numéro de facture (R2027-NNN) et l'échéance viennent du fichier Google
-- Sheets « Inscriptions Rallye 2027 » : on les garde aussi en base pour la
-- liste de l'admin et l'accueil le jour J.

alter table public.rallye_chiens alter column ruban drop not null;

alter table public.rallye_inscriptions
  add column if not exists facture_numero text,
  add column if not exists echeance date;

-- Bandeau « Besoin d'espace » (consigne 10 CHF en espèces à l'accueil) :
-- case indicative par chien dans le formulaire, pour prévoir le stock.
alter table public.rallye_chiens add column if not exists bandeau boolean not null default false;
