// supabase/functions/get-product-download/index.ts
// -----------------------------------------------------------------------------
// FERMÉE le 30.11.2026 (sécurité, lot 1). L'app est arrêtée et plus rien
// n'appelle cette fonction. Elle était dangereuse : le user_id venait du corps de la requête : avec l'identifiant d'un acheteur, on obtenait le lien du PDF. Remplacée par mes-achats (identité par JWT).
// Elle répond désormais 410 à tout appel, sans rien lire ni écrire.
// Code d'origine : git show 8c5d376:supabase/functions/get-product-download/index.ts
// Suppression définitive du déploiement : à décider avec Tiffany.
// -----------------------------------------------------------------------------

Deno.serve(() => new Response(JSON.stringify({ error: 'Ce service est fermé.' }), {
  status: 410,
  headers: { 'Content-Type': 'application/json' },
}));
