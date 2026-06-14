import { NextResponse } from 'next/server';
import { getAuthedClient } from '@/lib/supabase/server';
import { TURN_TIME_SECONDS } from '@/lib/types';

const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateInviteCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => CHARS[b % CHARS.length]).join('');
}

export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { board_size, player_count = 2 } = body;

  if (![7].includes(board_size)) {
    return NextResponse.json({ error: 'Invalid board size' }, { status: 400 });
  }

  if (![2, 3, 4].includes(player_count)) {
    return NextResponse.json({ error: 'Invalid player count' }, { status: 400 });
  }

  // Generate unique invite code with retry
  for (let attempt = 0; attempt < 3; attempt++) {
    const invite_code = generateInviteCode();

    const { data: game, error } = await supabase
      .from('games')
      .insert({
        board_size,
        player_count,
        status: 'waiting',
        player_r: user.id,
        invite_code,
        time_limit: TURN_TIME_SECONDS,
        rated: true,
      })
      .select('id, invite_code')
      .single();

    if (game) {
      return NextResponse.json({ invite_code: game.invite_code, gameId: game.id });
    }

    // If unique constraint violation, retry with new code
    if (error && error.code === '23505') continue;

    return NextResponse.json({ error: 'Failed to create invite game' }, { status: 500 });
  }

  return NextResponse.json({ error: 'Failed to generate unique code' }, { status: 500 });
}
