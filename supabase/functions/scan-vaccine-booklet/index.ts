// supabase/functions/scan-vaccine-booklet/index.ts
// -----------------------------------------------------------------------------
// FERMÉE le 30.11.2026 (sécurité, lot 1). L'app est arrêtée et plus rien
// n'appelle cette fonction. Elle était dangereuse : aucune vérification : n'importe qui pouvait envoyer une image, déposée dans le bucket public dog-photos puis envoyée à Groq (aux frais du club), sans limite de taille.
// Elle répond désormais 410 à tout appel, sans rien lire ni écrire.
// Code d'origine : git show 8c5d376:supabase/functions/scan-vaccine-booklet/index.ts
// Suppression définitive du déploiement : à décider avec Tiffany.
// -----------------------------------------------------------------------------

Deno.serve(() => new Response(JSON.stringify({ error: 'Ce service est fermé.' }), {
  status: 410,
  headers: { 'Content-Type': 'application/json' },
}));
