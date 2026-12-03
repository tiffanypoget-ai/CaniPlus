-- 03.12.2026 : numéro de la facture de cotisation de chaque compte, pour
-- « Ma cotisation 2027 » dans caniplus.ch/espace. Écrit par validate-adhesion
-- (nouvelle facture, doublon ou membre déjà facturé), lu par ma-cotisation.
-- Sans ligne ici, ma-cotisation cherche par l'email du compte.
-- Aucune règle d'accès : seul le serveur (clé service) lit et écrit. Un membre
-- ne peut donc pas y mettre le numéro de quelqu'un d'autre.
create table if not exists public.cotisations (
  user_id uuid not null references auth.users(id) on delete cascade,
  annee int not null,
  facture text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, annee)
);
alter table public.cotisations enable row level security;
revoke all on table public.cotisations from anon, authenticated;
