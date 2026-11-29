-- Appliquée le 29.11.2026 (accord de Tiffany). L'app est fermée : on arrête
-- ce qu'elle seule lisait. Désactivation, aucune donnée ni fonction supprimée.
-- Réactiver : ALTER TABLE ... ENABLE TRIGGER ...
alter table public.profiles disable trigger trg_create_welcome_conversation;   -- conversation de bienvenue (messagerie fermée)
alter table public.group_courses disable trigger trg_notify_new_group_course;  -- cloche de l'app
alter table public.private_course_requests disable trigger trg_notify_private_course; -- cloche de l'app (l'email aux invités reste)
