import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { createClient } from '@/lib/supabase/client';

/**
 * Register for push notifications and persist the device token. No-ops on web.
 * Call once the native shell mounts (see native.ts). Token upsert is skipped if
 * no user is signed in yet — re-registration happens on the next launch when a
 * session is present.
 *
 * @param onOpenGame  navigate callback for when the user taps a notification.
 */
export async function registerPush(onOpenGame: (path: string) => void): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
    perm = await PushNotifications.requestPermissions();
  }
  if (perm.receive !== 'granted') return;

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
