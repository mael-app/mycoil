import { browser } from '$app/env';
import * as env from '$app/env/public';
import { supabase } from '#lib/supabase.ts';

function decodeBase64Url(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function encodeBase64Url(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const STEP_TIMEOUT_MS = 15_000;

/** Fails with the name of the step instead of leaving the interface waiting forever. */
function withTimeout<T>(step: string, promise: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${step} took too long. Close the app, reopen it and try again.`)), STEP_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function usesCurrentKey(subscription: PushSubscription) {
  const key = subscription.options.applicationServerKey;
  return !!key && encodeBase64Url(key) === env.PUBLIC_VAPID_PUBLIC_KEY;
}

export async function enablePushNotifications(): Promise<{ error: string | null }> {
  try {
    return await subscribeDevice();
  } catch (error) {
    return { error: `Could not enable notifications: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function subscribeDevice() {
  if (!browser || !supabase) return { error: 'Supabase is not configured.' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { error: 'Push notifications are not supported in this browser.' };
  }
  if (!env.PUBLIC_VAPID_PUBLIC_KEY) return { error: 'Push notifications are not configured yet.' };

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { error: 'Notification permission was not granted.' };

  const { data: { user } } = await withTimeout('Checking your account', supabase.auth.getUser());
  if (!user) return { error: 'Sign in before enabling notifications.' };

  await withTimeout('Installing the service worker', navigator.serviceWorker.register('/sw.js'));
  // Subscribing requires an active worker, not just a registered one.
  const registration = await withTimeout('Starting the service worker', navigator.serviceWorker.ready);
  const existing = await registration.pushManager.getSubscription();
  // A subscription made with a previous key can neither be reused nor replaced in place.
  if (existing && !usesCurrentKey(existing)) await existing.unsubscribe();
  const subscription = await withTimeout('Subscribing this device', registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeBase64Url(env.PUBLIC_VAPID_PUBLIC_KEY)
  }));
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { error: 'Could not read the push subscription.' };

  const { error } = await withTimeout('Saving the subscription', supabase.from('push_subscriptions').upsert({
    user_id: user.id,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    timezone: deviceTimezone()
  }, { onConflict: 'user_id,endpoint' }));
  // Without a saved row nothing can be sent: let the button offer another try.
  if (error) await subscription.unsubscribe();

  return { error: error?.message ?? null };
}

function deviceTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Keeps night hours right when the device travels. */
export async function refreshPushTimezone() {
  if (!browser || !supabase || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  await supabase.from('push_subscriptions').update({ timezone: deviceTimezone() }).eq('endpoint', subscription.endpoint);
}

export async function getPushStatus() {
  if (!browser || !('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported' as const;
  if (Notification.permission === 'denied') return 'denied' as const;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  return subscription && usesCurrentKey(subscription) ? 'enabled' as const : 'idle' as const;
}
