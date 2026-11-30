-- 30.11.2026 : claude_fiches_backup (8 lignes, ancienne sauvegarde des fiches)
-- n'est lue par rien. RLS active sans règle la protégeait déjà ; on retire
-- en plus les droits des rôles publics. Suppression laissée à Tiffany.
revoke all on table public.claude_fiches_backup from anon, authenticated;
