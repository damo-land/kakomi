import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const supabase = createAdminClient();

  const { data: game, error } = await supabase
    .from('games')
    .select('id, board_size, status, player_r, player_b, rated, created_at')
    .eq('invite_code', code.toUpperCase())
    .single();

  if (error || !game) {
    return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
  }

  if (game.status !== 'waiting' || game.player_b !== null) {
    return NextResponse.json({ error: 'This invite is no longer available' }, { status: 410 });
  }

  // Fetch creator profile
  const { data: creator } = await supabase
    .from('profiles')
    .select('display_name, username, avatar_seed')
    .eq('id', game.player_r)
    .single();

  return NextResponse.json({
    gameId: game.id,
    board_size: game.board_size,
    status: game.status,
    rated: game.rated,
    created_at: game.created_at,
    creator: creator || { display_name: null, username: 'Unknown', avatar_seed: 0 },
  });
}
