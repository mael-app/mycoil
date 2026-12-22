import * as webpush from 'jsr:@negrel/webpush@^0.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);
const vapidSubject = Deno.env.get('VAPID_SUBJECT')!;
const vapidKeys = await webpush.importVapidKeys(JSON.parse(Deno.env.get('VAPID_KEYS_JSON')!));
const cronSecret = Deno.env.get('CRON_SECRET');
if (!cronSecret) throw new Error('CRON_SECRET is not set.');
const applicationServer = await webpush.ApplicationServer.new({
  contactInformation: vapidSubject,
  vapidKeys
});

// Nothing is sent between these local hours: a reminder due at night waits for the morning.
const QUIET_FROM = 22;
const QUIET_UNTIL = 9;

function isQuiet(timezone: string | null) {
  if (!timezone) return false;
  try {
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' }).format());
    return hour >= QUIET_FROM || hour < QUIET_UNTIL;
  } catch {
    return false;
  }
}

Deno.serve(async (request) => {
  if (request.headers.get('x-cron-secret') !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const now = new Date().toISOString();
  const { data: settings, error: settingsError } = await supabase
    .from('coil_settings')
    .select('user_id, next_change_at, last_notified_at')
    .gt('coil_count', 0)
    .lte('next_change_at', now);

  if (settingsError) return Response.json({ error: settingsError.message }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const setting of settings ?? []) {
    if (setting.last_notified_at && new Date(setting.last_notified_at) >= new Date(setting.next_change_at)) continue;

    const { data: subscriptions } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth, timezone')
      .eq('user_id', setting.user_id);

    // Devices are notified together, so wait until it is daytime for all of them.
    if (subscriptions?.some((subscription) => isQuiet(subscription.timezone))) continue;

    let delivered = false;
    for (const subscription of subscriptions ?? []) {
      try {
        const subscriber = applicationServer.subscribe({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth }
        });
        await subscriber.pushTextMessage(JSON.stringify({
          title: 'Time for a fresh coil',
          body: 'Your current coil has reached its rhythm. Swap it when you are ready.',
          url: '/',
          tag: `coil-change-${setting.user_id}`
        }), { ttl: 86_400, urgency: webpush.Urgency.High, topic: 'coil-change' });
        delivered = true;
        sent += 1;
      } catch (error) {
        if (error instanceof webpush.PushMessageError && [404, 410].includes(error.response.status)) {
          await supabase.from('push_subscriptions').delete().eq('id', subscription.id);
          continue;
        }
        failed += 1;
        const reason = error instanceof webpush.PushMessageError
          ? `${error.response.status} ${await error.response.text()}`
          : String(error);
        console.error(`Push to subscription ${subscription.id} failed: ${reason}`);
      }
    }

    if (delivered) {
      await supabase.from('coil_settings').update({ last_notified_at: now }).eq('user_id', setting.user_id);
    }
  }

  return Response.json({ sent, failed });
});
