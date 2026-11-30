-- 30.11.2026 : plus aucun tiret cadratin (—) ni demi-cadratin (–) dans les
-- themes et les bundles editoriaux, quelle que soit la fonction qui ecrit.
-- Les consignes des prompts l'interdisent deja, mais le modele en laisse
-- passer (3 dans la fiche premium du bundle du 30.11). Filet cote base.
--   « ETAPE 1 — Titre »  ->  « ETAPE 1 : Titre »
--   « a — b »            ->  « a, b »
--   tiret colle restant  ->  « - »

create or replace function public.editorial_sans_tirets(t text)
returns text language sql immutable set search_path = '' as $$
  select case when t is null or t !~ '[—–]' then t else
    regexp_replace(
      regexp_replace(
        regexp_replace(t, '([ÉE]TAPE|[ÉE]tape)\s+(\d+)\s*[—–]\s*', '\1 \2 : ', 'g'),
        '\s+[—–]\s+', ', ', 'g'),
      '[—–]', '-', 'g')
  end
$$;

create or replace function public.trg_editorial_sans_tirets()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.theme             := public.editorial_sans_tirets(new.theme);
  new.theme_description := public.editorial_sans_tirets(new.theme_description);
  new.theme_rationale   := public.editorial_sans_tirets(new.theme_rationale);
  new.content_blog            := public.editorial_sans_tirets(new.content_blog::text)::jsonb;
  new.content_premium         := public.editorial_sans_tirets(new.content_premium::text)::jsonb;
  new.content_instagram       := public.editorial_sans_tirets(new.content_instagram::text)::jsonb;
  new.content_facebook        := public.editorial_sans_tirets(new.content_facebook::text)::jsonb;
  new.content_notification    := public.editorial_sans_tirets(new.content_notification::text)::jsonb;
  new.content_google_business := public.editorial_sans_tirets(new.content_google_business::text)::jsonb;
  return new;
end
$$;

-- editorial_sans_tirets reste appelable : fonction pure, et le trigger l appelle avec les droits de l appelant.
revoke execute on function public.trg_editorial_sans_tirets() from public, anon, authenticated;

drop trigger if exists trg_editorial_sans_tirets on public.editorial_bundles;
create trigger trg_editorial_sans_tirets
  before insert or update on public.editorial_bundles
  for each row execute function public.trg_editorial_sans_tirets();
