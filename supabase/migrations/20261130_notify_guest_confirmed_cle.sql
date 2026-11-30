-- 30.11.2026 : notify-guest-confirmed n'accepte plus les appels anonymes.
-- La base s'identifie avec le CRON_SECRET, rangé dans le coffre (Vault) à
-- partir de la tâche planifiée qui l'utilise déjà. La valeur n'apparaît
-- jamais dans ce fichier.
do $$
declare v text;
begin
  if not exists (select 1 from vault.secrets where name = 'cron_secret') then
    select substring(command from $r$'Bearer ' \|\| '([^']+)'$r$) into v
      from cron.job where jobname = 'publish-scheduled-bundles';
    if v is null or length(v) < 16 then
      raise exception 'CRON_SECRET introuvable dans la tâche publish-scheduled-bundles';
    end if;
    perform vault.create_secret(v, 'cron_secret', 'CRON_SECRET des fonctions edge, pour les appels faits par la base');
  end if;
end $$;

create or replace function public.notifier_invite_creneau_confirme()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  -- Uniquement au PASSAGE à 'confirmed'. Sans ce test, chaque enregistrement
  -- ultérieur d'une demande déjà confirmée (changer une note, ajuster la durée)
  -- renvoyait l'email.
  if new.status = 'confirmed'
     and coalesce(old.status, '') is distinct from 'confirmed'
     and new.user_id is null
     and new.guest_email is not null
     and coalesce(new.payment_status, 'pending') <> 'paid'
  then
    perform net.http_post(
      url := 'https://oncbeqnznrqummxmqxbx.supabase.co/functions/v1/notify-guest-confirmed',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization',
        'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'), '')),
      body := jsonb_build_object('request_id', new.id)
    );
  end if;
  return new;
end;
$function$;
revoke execute on function public.notifier_invite_creneau_confirme() from public, anon, authenticated;
