import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { createClient } from '@/lib/supabase/client';

// Listeners are added once per app run; register() runs once per signed-in
// user, so a sign-in mid-session (or a different account on the same device)
// still stores its token, without stacking duplicate listeners.
let listenersAdded = false;
let registeredFor: string | null = null;

/**
 * Register for push notifications and persist the device token. No-ops on web.
 * Safe to call repeatedly: native.ts calls it whenever the signed-in user
 * changes. Nothing happens while signed out (no permission prompt, no token).
 *
 * @param onOpenGame  navigate callback for when the user taps a notification.
 */
export async function registerPush(onOpenGame: (path: string) => void): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  // Signed out, a token has nowhere to go, and iOS asks only once: hold the
  // prompt until a launch that has a session.
  const { data: { session } } = await createClient().auth.getSession();
  if (!session) return;
  if (registeredFor === session.user.id) return;
  registeredFor = session.user.id;

  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
    perm = await PushNotifications.requestPermissions();
  }
  if (perm.receive !== 'granted') return;

  if (listenersAdded) {
    await PushNotifications.register();
    return;
  }
  listenersAdded = true;

  PushNotifications.addListener('registration', async (token) => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase
      .from('device_tokens')
      .upsert(
        { user_id: user.id, token: token.value, platform: Capacitor.getPlatform(), updated_at: new Date().toISOString() },
        { onConflict: 'user_id,token' },
      );
  });

  // Tap on a notification → deep-link into the game.
  PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const gameId = action.notification.data?.gameId;
    if (gameId) onOpenGame(`/play/${gameId}`);
  });

  await PushNotifications.register();
}
