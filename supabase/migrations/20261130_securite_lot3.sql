-- Sécurité, lot 3 (30.11.2026) : base de données.

-- 1. request_is_privileged : un visiteur anonyme (rôle « anon ») n'est plus
--    considéré comme privilégié. Avant, « auth.uid() est nul » suffisait.
--    Privilégié = appel direct à la base (migrations, pg_cron : aucune
--    information de requête API), clé serveur, ou compte admin.
create or replace function public.request_is_privileged()
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), ''),
              nullif(current_setting('request.jwt.claim.role', true), '')) is null then
    return true;
  end if;
  return coalesce(auth.role(), '') = 'service_role'
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
end
$$;

-- 2. private_course_requests : la garde s'applique aussi à l'insertion.
--    Un membre ne peut plus créer une demande déjà « payée » ou fixer son prix.
create or replace function public.pcr_guard()
returns trigger language plpgsql security definer set search_path = public as $$
BEGIN
  IF request_is_privileged() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    IF NEW.payment_status IS DISTINCT FROM 'cash_pending' THEN NEW.payment_status := 'pending'; END IF;
    NEW.chosen_slot := NULL;
    NEW.price_chf := NULL;
    NEW.travel_extra_chf := NULL;
    NEW.paid_at := NULL;
    NEW.admin_notes := NULL;
    NEW.stripe_session_id := NULL;
    RETURN NEW;
  END IF;
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
     AND NEW.payment_status <> 'cash_pending' THEN
    NEW.payment_status := OLD.payment_status;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'cancelled' THEN
    NEW.status := OLD.status;
  END IF;
  NEW.chosen_slot := OLD.chosen_slot;
  NEW.price_chf := OLD.price_chf;
  NEW.paid_at := OLD.paid_at;
  NEW.admin_notes := OLD.admin_notes;
  RETURN NEW;
END
$$;
drop trigger if exists trg_pcr_guard on public.private_course_requests;
create trigger trg_pcr_guard before insert or update on public.private_course_requests
  for each row execute function public.pcr_guard();

-- 3. course_payments : un membre ne peut insérer qu'un paiement en attente.
drop policy if exists "Users can insert own payments" on public.course_payments;
create policy "Users can insert own payments" on public.course_payments
  for insert with check ((select auth.uid()) = user_id and status = 'pending' and paid_at is null);

-- 4. Lectures trop larges : plus personne ne lit les chiens, présences et
--    absences des autres (le site n'utilise pas ces lectures ; l'admin passe
--    par les fonctions serveur). Propriétaire, éducatrice et admin gardent
--    l'accès par les policies existantes ou ajoutées ici.
drop policy if exists dogs_select_members on public.dogs;
drop policy if exists ca_read on public.course_attendance;
create policy ca_read_own on public.course_attendance
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists wa_read on public.weekly_absences;
create policy wa_read_own on public.weekly_absences
  for select to authenticated using (user_id = (select auth.uid()));
create policy wa_read_educatrice on public.weekly_absences
  for select to authenticated using (public.is_educatrice());

-- 5. Fonctions internes (déclencheurs) : plus appelables depuis l'API.
revoke execute on function public.claim_guest_purchases() from public, anon, authenticated;
revoke execute on function public.pcr_guard() from public, anon, authenticated;
revoke execute on function public.subscriptions_guard() from public, anon, authenticated;
revoke execute on function public.profiles_protect_sensitive() from public, anon, authenticated;
revoke execute on function public.defi_progression_guard_insert() from public, anon, authenticated;
revoke execute on function public.defi_progression_guard_update() from public, anon, authenticated;
revoke execute on function public.notifier_invite_creneau_confirme() from public, anon, authenticated;
revoke execute on function public.request_is_privileged() from public, anon, authenticated;
alter function public.compta_touch_updated_at() set search_path = public;
alter function public.set_webinar_access_updated_at() set search_path = public;

-- 6. Stockage : taille maximale et types autorisés (modèle : attestations-rc).
--    Les fichiers déjà en place ne sont pas touchés.
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif']
  where id in ('avatars','news-images','article-covers','app-images');
update storage.buckets set file_size_limit = 15728640,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif']
  where id = 'dog-photos';
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf']
  where id = 'chat-attachments';
update storage.buckets set file_size_limit = 20971520,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/heic','image/heif']
  where id in ('compta-justificatifs','fiches-personnelles');
update storage.buckets set file_size_limit = 20971520, allowed_mime_types = array['application/pdf']
  where id = 'fiches-pratiques';
update storage.buckets set file_size_limit = 104857600, allowed_mime_types = array['application/pdf']
  where id = 'digital-products';
