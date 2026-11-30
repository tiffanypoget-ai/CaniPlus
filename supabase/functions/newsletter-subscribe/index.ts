// supabase/functions/newsletter-subscribe/index.ts
// -----------------------------------------------------------------------------
// FERMÉE le 30.11.2026 (sécurité, lot 1). Aucune page du site ni fonction ne
// l'appelle plus, et elle était ouverte à tous sans limite : n'importe qui
// pouvait inscrire des adresses en masse dans la liste Brevo du club.
// Elle répond désormais 410 à tout appel, sans rien lire ni écrire.
// Code d'origine : git show e971790:supabase/functions/newsletter-subscribe/index.ts
// Si un formulaire d'inscription revient sur le site : restaurer, avec champ
// piège et limite par adresse IP et par email.
// -----------------------------------------------------------------------------

Deno.serve(() => new Response(JSON.stringify({ error: 'Ce service est fermé.' }), {
  status: 410,
  headers: { 'Content-Type': 'application/json' },
}));
