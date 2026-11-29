# Cron des thèmes du lundi déplacé dans Supabase (29.11.2026)

Job pg_cron `propose-themes-weekly`, lundi 05:15 UTC, appelle
`propose-editorial-themes` avec la clé anon en Authorization et
`{"cron_secret": <CRON_SECRET>}` dans le corps. Le secret n'est pas écrit ici :
il a été recopié en SQL depuis le job `publish-scheduled-bundles`.

Il double le cron Vercel du projet de l'app (`api/cron/propose-themes.js`,
05:00 UTC). Pas de doublon de propositions : la fonction ne fait rien s'il
y a déjà 3 propositions dans les 7 derniers jours. Le cron Vercel disparaîtra
avec le projet de l'app ; ce job prend alors le relais seul.

Vérifier un lundi : `select status_code, content from net._http_response
order by created desc limit 5;` vers 05:15 UTC.
