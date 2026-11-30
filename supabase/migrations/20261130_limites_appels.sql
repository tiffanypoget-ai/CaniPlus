-- Sécurité, lot 4 (30.11.2026) : limite d'appels des formulaires publics.
-- Un compteur par clé (« coaching:ip:1.2.3.4 », « coaching:email:x@y.ch »…)
-- sur une fenêtre glissante simple. Réservé aux fonctions serveur (clé
-- service) : ni les visiteurs ni les membres ne peuvent l'appeler.
create table if not exists public.limites_appels (
  cle text primary key,
  debut timestamptz not null default now(),
  n integer not null default 0
);
alter table public.limites_appels enable row level security;

-- Renvoie true si l'appel est autorisé (et le compte), false si la limite est atteinte.
create or replace function public.limiter_appel(p_cle text, p_max integer, p_fenetre_s integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  insert into public.limites_appels as l (cle, debut, n) values (left(p_cle, 200), now(), 1)
  on conflict (cle) do update
    set n = case when l.debut < now() - make_interval(secs => p_fenetre_s) then 1 else l.n + 1 end,
        debut = case when l.debut < now() - make_interval(secs => p_fenetre_s) then now() else l.debut end
  returning n into v_n;
  return v_n <= p_max;
end
$$;
revoke execute on function public.limiter_appel(text, integer, integer) from public, anon, authenticated;
grant execute on function public.limiter_appel(text, integer, integer) to service_role;

-- Ménage : les compteurs de plus d'un jour ne servent plus.
select cron.schedule('limites-appels-menage', '17 3 * * *', $$delete from public.limites_appels where debut < now() - interval '1 day'$$);
