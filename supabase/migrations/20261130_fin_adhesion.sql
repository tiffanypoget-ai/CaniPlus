-- 30.11.2026 : fin d'adhésion programmée depuis l'admin (onglet Membres).
-- profiles.member_until = dernier jour comme membre du club. Le lendemain
-- (heure suisse), la personne passe automatiquement en « externe ».
-- Rien d'autre ne change : ni premium, ni compte, ni factures.

alter table public.profiles add column if not exists member_until date;
comment on column public.profiles.member_until is
  'Dernier jour comme membre du club. Le lendemain, user_type passe à external (cron fin-adhesion-quotidienne).';

create or replace function public.appliquer_fins_adhesion()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.profiles
     set user_type = 'external', member_until = null
   where member_until is not null
     and member_until < (now() at time zone 'Europe/Zurich')::date;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke execute on function public.appliquer_fins_adhesion() from public, anon, authenticated;

-- Chaque nuit à 23h30 UTC = 0h30 (hiver) ou 1h30 (été) à Ballaigues.
select cron.schedule('fin-adhesion-quotidienne', '30 23 * * *', $$select public.appliquer_fins_adhesion()$$);
