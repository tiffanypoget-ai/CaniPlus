-- Sécurité, lot 4 (30.11.2026) : journal des actions faites depuis l'admin.
-- Écrit par admin-auth-proxy (clé service) ; lecture réservée aux admins.
create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  admin_id uuid,
  admin_email text,
  cible text not null,
  action text,
  details jsonb not null default '{}'::jsonb
);
comment on table public.admin_actions is 'Journal des actions faites depuis caniplus.ch/admin (écrit par admin-auth-proxy). Lecture : admins seulement.';
create index if not exists admin_actions_cree_le_idx on public.admin_actions (cree_le desc);
alter table public.admin_actions enable row level security;
create policy admin_actions_lecture_admin on public.admin_actions for select to authenticated using (public.is_admin());
