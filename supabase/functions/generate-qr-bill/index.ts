// supabase/functions/generate-qr-bill/index.ts
// -----------------------------------------------------------------------------
// FERMÉE le 30.11.2026 (sécurité, lot 1). L'app est arrêtée et plus rien
// n'appelle cette fonction. Elle était dangereuse : le montant de la facture venait de la requête (facture QR de cotisation dans l'app). Remplacée par validate-adhesion.
// Elle répond désormais 410 à tout appel, sans rien lire ni écrire.
// Code d'origine : git show 8c5d376:supabase/functions/generate-qr-bill/index.ts
// Suppression définitive du déploiement : à décider avec Tiffany.
// -----------------------------------------------------------------------------

Deno.serve(() => new Response(JSON.stringify({ error: 'Ce service est fermé.' }), {
  status: 410,
  headers: { 'Content-Type': 'application/json' },
}));
