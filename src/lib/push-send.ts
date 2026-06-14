import type { SupabaseClient } from '@supabase/supabase-js';
import { GoogleAuth } from 'google-auth-library';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

// Service account JSON for the Firebase project, as a single env var (stringified).
// FCM delivers to Android natively and to iOS via the APNs key uploaded in Firebase,
// so one sender covers both platforms.
function getServiceAccount(): Record<string, string> | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    console.error('FCM_SERVICE_ACCOUNT is not valid JSON');
    return null;
  }
}

let auth: GoogleAuth | null = null;

/**
 * Send a push to every device token belonging to a user. No-op (with a warning) if
 * FCM credentials aren't configured, so the rest of the app works without push set up.
 */
export async function sendPushToUser(
  admin: SupabaseClient,
  userId: string,
  payload: PushPayload,
): Promise<void> {
  const sa = getServiceAccount();
  if (!sa) {
    console.warn('FCM_SERVICE_ACCOUNT not set — skipping push notification');
    return;
  }

  const { data: tokens } = await admin
    .from('device_tokens')
    .select('token')
    .eq('user_id', userId);
  if (!tokens || tokens.length === 0) return;

  if (!auth) {
    auth = new GoogleAuth({
      credentials: sa,
      scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
    });
  }
  const client = await auth.getClient();
  const accessToken = (await client.getAccessToken()).token;
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  await Promise.all(
    tokens.map(({ token }) =>
      fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: payload.title, body: payload.body },
            data: payload.data ?? {},
            apns: { payload: { aps: { sound: 'default' } } },
          },
        }),
      }).catch(() => {
        // Ignore individual send failures (e.g. stale token); pruning can be added later.
      }),
    ),
  );
}
