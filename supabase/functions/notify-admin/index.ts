// supabase/functions/notify-admin/index.ts
// -----------------------------------------------------------------------------
// Notifie les administrateurs CaniPlus (Tiffany & co) sur 3 canaux :
//   1. In-app : INSERT dans la table public.admin_notifications (cloche admin)
//   2. Push web : envoie un push aux admins abonnes via web-push
//   3. Email : envoie un email transactionnel via Brevo SMTP API a info@caniplus.ch
//
// Auth (30.11.2026, sécurité lot 1) : uniquement une clé serveur, en
// Authorization: Bearer. Reconnue si c'est la clé service de l'environnement,
// le CRON_SECRET, ou toute clé qui a les droits admin du projet (ancien format
// JWT ou nouvelle clé secrète). Plus de mot de passe admin, plus de liste de
// messages acceptés sans vérification : n'importe qui pouvait envoyer de
// fausses notifications (« paiement reçu »…) dans la boîte de Tiffany.
// kind 'ping' : vérifie l'accès sans rien envoyer.
//
// Body :
//   {
//     kind: 'payment_received' | 'private_request' | 'new_member' |
//           'premium_canceled' | 'course_canceled' | 'publish_reminder' |
//           'newsletter_signup' | 'soiree_fiche_manquante',
//     title: string,
//     body?: string,
//     metadata?: object,
//     channels?: ('in_app' | 'push' | 'email')[]   // par defaut : tous
//   }
// -----------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'https://esm.sh/web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BREVO_API_URL = 'https://api.brevo.com/v3';
const ADMIN_EMAIL = 'info@caniplus.ch';
const ADMIN_NAME = 'Tiffany Cotting';
const SENDER_EMAIL = 'info@caniplus.ch';
const SENDER_NAME = 'CaniPlus';

// Depuis la fin de l'app (novembre 2026), l'admin est sur le site. Chaque
// notification ouvre l'onglet qui la concerne (admin.js lit le #onglet).
const ADMIN_URL = 'https://caniplus.ch/admin';
const ONGLET_PAR_KIND: Record<string, string> = {
  new_member: 'adhesions',
  private_request: 'cours',
  course_canceled: 'cours',
  soiree_fiche_manquante: 'soirees',
};
const lienAdmin = (kind: string) => (ONGLET_PAR_KIND[kind] ? `${ADMIN_URL}#${ONGLET_PAR_KIND[kind]}` : ADMIN_URL);

const VAPID_PUBLIC = 'BPzDogj1Yt0zU_REZk5GNHZdCPNSfjAVNRgD7B0Azdwt6pxwyM4oLSQmiv0SehIsrhGQkkD3sQTa31tT8tc25dc';

function ok(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
function fail(message: string, status = 400) { return ok({ error: message }, status); }
// Les titres reprennent des noms saisis par des visiteurs (adhésion, demande de
// cours) : on les échappe avant de les mettre dans le mail HTML.
const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function sendInApp(supabase: any, kind: string, title: string, body: string | null, metadata: any) {
  const { data, error } = await supabase
    .from('admin_notifications')
    .insert({ kind, title, body, metadata: metadata ?? {} })
    .select('id')
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data.id };
}

async function sendPush(supabase: any, kind: string, title: string, body: string | null, metadata: any) {
  // Recupere les admins (role=admin) et leurs subscriptions push
  const { data: admins, error: aErr } = await supabase
    .from('profiles')
    .select('id')
    .eq('role', 'admin');
  if (aErr || !admins?.length) return { ok: false, error: aErr?.message ?? 'no admins' };

  const adminIds = admins.map((a: any) => a.id);
  const { data: subs, error: sErr } = await supabase
    .from('push_subscriptions')
    .select('user_id, subscription')
    .in('user_id', adminIds);
  if (sErr) return { ok: false, error: sErr.message };
  if (!subs?.length) return { ok: true, sent: 0, skipped: 'aucun admin abonne push' };

  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
  if (!vapidPrivate) return { ok: false, error: 'VAPID_PRIVATE_KEY manquante' };

  webpush.setVapidDetails('mailto:' + ADMIN_EMAIL, VAPID_PUBLIC, vapidPrivate);

  let sent = 0; let failed = 0;
  // Envoi parallele pour eviter la latence cumulee si plusieurs admins.
  // urgency='high' + TTL=60s => FCM/APNs livrent immediatement, pas de batching.
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({
        title: `Admin · ${title}`,
        body: body ?? '',
        url: lienAdmin(kind),
        kind,
        metadata,
      }), {
        TTL: 60,
        urgency: 'high',
        headers: { 'Urgency': 'high' },
      });
      sent++;
    } catch (_) { failed++; }
  }));
  return { ok: true, sent, failed };
}

async function sendEmail(kind: string, title: string, body: string | null, metadata: any) {
  const apiKey = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!apiKey) return { ok: false, error: 'BREVO_API_KEY manquante' };

  const subject = `[CaniPlus admin] ${String(title).replace(/[\r\n]+/g, ' ')}`;
  const metaHtml = metadata && Object.keys(metadata).length > 0
    ? `<details style="margin-top:18px;"><summary style="cursor:pointer;color:#6b7280;font-size:13px;">Détails techniques</summary><pre style="background:#f4f6f8;padding:12px;border-radius:8px;font-size:12px;overflow:auto;">${esc(JSON.stringify(metadata, null, 2))}</pre></details>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F8F5F0;font-family:Inter,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8F5F0;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
      <tr><td style="padding:24px 32px;background:#1F1F20;">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#2BABE1;font-weight:600;">CaniPlus &middot; Admin</p>
        <p style="margin:4px 0 0 0;font-size:13px;color:rgba(255,255,255,0.7);">${esc(kind)}</p>
      </td></tr>
      <tr><td style="padding:32px;">
        <h2 style="margin:0 0 12px 0;font-family:'Playfair Display',Georgia,serif;font-size:22px;color:#1F1F20;font-weight:600;">${esc(title)}</h2>
        ${body ? `<p style="margin:0;font-size:15px;line-height:1.6;color:#374151;">${esc(body)}</p>` : ''}
        ${metaHtml}
        <div style="margin-top:24px;">
          <a href="${lienAdmin(kind)}" style="display:inline-block;background:#2BABE1;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">Ouvrir l'admin</a>
        </div>
      </td></tr>
      <tr><td style="padding:18px 32px;background:#F8F5F0;font-size:12px;color:#6b7280;text-align:center;">
        Notification automatique CaniPlus &middot; ${new Date().toLocaleString('fr-CH')}
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

  const r = await fetch(`${BREVO_API_URL}/smtp/email`, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', 'accept': 'application/json' },
    body: JSON.stringify({
      sender: { name: SENDER_NAME, email: SENDER_EMAIL },
      to: [{ email: ADMIN_EMAIL, name: ADMIN_NAME }],
      subject,
      htmlContent: html,
    }),
  });
  if (!r.ok) {
    let msg = `Brevo ${r.status}`;
    try { const j = await r.json(); if (j?.message) msg = j.message; } catch {}
    return { ok: false, error: msg };
  }
  const j = await r.json().catch(() => ({}));
  return { ok: true, messageId: j?.messageId };
}

// Clé serveur : comparaison directe d'abord, puis, si le format diffère (ancien
// JWT service_role ou nouvelle clé secrète), on demande une opération réservée
// aux clés admin. La clé publique (anon) échoue toujours ici.
async function cleServeur(bearer: string): Promise<boolean> {
  if (!bearer) return false;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const cron = Deno.env.get('CRON_SECRET') ?? '';
  if ((service && bearer === service) || (cron && bearer === cron)) return true;
  try {
    const c = createClient(Deno.env.get('SUPABASE_URL') ?? '', bearer, { auth: { persistSession: false } });
    const { error } = await c.auth.admin.listUsers({ page: 1, perPage: 1 });
    return !error;
  } catch (_e) {
    return false;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  let body: any = {};
  try { body = await req.json(); } catch {}
  const { kind, title, body: msgBody, metadata, channels } = body ?? {};

  if (!(await cleServeur(bearer))) {
    console.warn(`[notify-admin] appel refusé (kind=${String(kind ?? '').slice(0, 40)})`);
    return fail('Non autorise', 401);
  }
  if (kind === 'ping') return ok({ ok: true, ping: true });

  if (!kind || !title) return fail('kind et title requis');

  const validKinds = [
    'payment_received', 'private_request', 'new_member',
    'premium_canceled', 'course_canceled', 'publish_reminder', 'newsletter_signup',
    'soiree_fiche_manquante',
  ];
  if (!validKinds.includes(kind)) return fail(`kind invalide : ${kind}`);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  // Par defaut, on envoie sur les 3 canaux
  const enabled = Array.isArray(channels) && channels.length > 0
    ? channels
    : ['in_app', 'push', 'email'];

  const results: Record<string, unknown> = {};

  if (enabled.includes('in_app')) {
    results.in_app = await sendInApp(supabase, kind, title, msgBody ?? null, metadata);
  }
  if (enabled.includes('push')) {
    try {
      results.push = await sendPush(supabase, kind, title, msgBody ?? null, metadata);
    } catch (e) {
      results.push = { ok: false, error: (e as Error).message };
    }
  }
  if (enabled.includes('email')) {
    try {
      results.email = await sendEmail(kind, title, msgBody ?? null, metadata);
    } catch (e) {
      results.email = { ok: false, error: (e as Error).message };
    }
  }

  return ok({ success: true, kind, title, channels: enabled, results });
});
