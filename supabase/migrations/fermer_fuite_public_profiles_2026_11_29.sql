-- Appliquée le 29.11.2026 (accord de Tiffany).
-- La vue public_profiles (SECURITY DEFINER) laissait tout compte connecté lire
-- le nom complet et le rôle de tous les profils. Elle servait au chat de l'app,
-- fermé. Rien sur le site ne l'utilise. On retire l'accès, la vue reste.
revoke select on public.public_profiles from authenticated, anon;
-- Le grand ménage mensuel (cron) ne doit pas être appelable par le public.
revoke execute on function public.nettoyer_demandes_sans_suite() from anon, authenticated, public;
