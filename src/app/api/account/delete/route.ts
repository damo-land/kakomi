import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';

// In-app account deletion (Apple Guideline 5.1.1(v) — required once accounts exist).
//
// FK cascade map:
//   profiles.id           → auth.users(id)  ON DELETE CASCADE
//   ratings.user_id       → profiles(id)    ON DELETE CASCADE
//   rating_history.user_id→ profiles(id)    ON DELETE CASCADE
//   matchmaking_queue.user_id → profiles(id) ON DELETE CASCADE
//   games.player_*        → profiles(id)    (NO on-delete → would RESTRICT)
//
// So: null the user's game slots first (games are shared — keep the row so the
// opponent retains their history), THEN delete the auth user, which cascades the rest.
export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const uid = user.id;

  // Anonymize the user's slots in any games so the FK no longer blocks the cascade.
  for (const slot of ['player_r', 'player_b', 'player_g', 'player_y'] as const) {
    const { error } = await admin.from('games').update({ [slot]: null }).eq(slot, uid);
    if (error) {
      return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 });
    }
  }

  // Cascades: profiles → ratings, rating_history, matchmaking_queue.
  const { error: delError } = await admin.auth.admin.deleteUser(uid);
  if (delError) {
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
