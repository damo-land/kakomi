import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';
import { sendPushToUser } from '@/lib/push-send';

// Called by the mover's client after it completes a turn, to push "your turn" to the
// opponent (whose app may be backgrounded). Scoped to 2-player games for v1.
export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { gameId } = await request.json();
  if (!gameId) {
    return NextResponse.json({ error: 'Missing gameId' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: game } = await admin
    .from('games')
    .select('id, player_r, player_b, player_count, status')
    .eq('id', gameId)
    .single();

  if (!game) {
    return NextResponse.json({ error: 'Game not found' }, { status: 404 });
  }

  const players = [game.player_r, game.player_b].filter(Boolean) as string[];
  if (!players.includes(user.id)) {
    return NextResponse.json({ error: 'Not a player in this game' }, { status: 403 });
  }

  const opponent = players.find((p) => p !== user.id);
  if (!opponent) {
    // Opponent slot not filled yet — nothing to notify.
    return NextResponse.json({ ok: true, skipped: 'no opponent' });
  }

  const { data: me } = await admin
    .from('profiles')
    .select('display_name, username')
    .eq('id', user.id)
    .single();
  const moverName = me?.display_name || me?.username || 'Your opponent';

  await sendPushToUser(admin, opponent, {
    title: 'Your turn',
    body: `${moverName} moved — your turn in Kakomi.`,
    data: { gameId: String(gameId) },
  });

  return NextResponse.json({ ok: true });
}
