import { NextRequest, NextResponse } from 'next/server';
import { getAuthedClient } from '@/lib/supabase/server';
import { Cell, PlayerColor, Handicaps } from '@/lib/types';
import { mctsMove, netPlacement } from '@/lib/ai/expert-engine';

// In-memory per-user rate limiter: 10 requests per 60 s (resets on server restart)
const userRequestTimes = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (userRequestTimes.get(userId) ?? []).filter(t => t > cutoff);
  if (recent.length >= RATE_LIMIT) {
    userRequestTimes.set(userId, recent);
    return true;
  }
  recent.push(now);
  userRequestTimes.set(userId, recent);
  return false;
}

// ── API Handler ──

interface MoveRequest {
  board: Cell[][];
  player: PlayerColor;
  players: PlayerColor[];
  handicaps?: Handicaps;
  phase?: 'placing' | 'moving';
}

const VALID_COLORS = new Set(['R', 'B', 'G', 'Y']);

function isValidBoard(board: unknown): board is Cell[][] {
  if (!Array.isArray(board) || board.length !== 7) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== 7) return false;
    for (const cell of row) {
      if (typeof cell !== 'object' || cell === null) return false;
      const c = cell as Record<string, unknown>;
      if (c.stone !== null && !VALID_COLORS.has(c.stone as string)) return false;
      if (c.wallTop !== null && !VALID_COLORS.has(c.wallTop as string)) return false;
      if (c.wallLeft !== null && !VALID_COLORS.has(c.wallLeft as string)) return false;
    }
  }
  return true;
}

export async function POST(req: NextRequest) {
  // Require authentication to prevent unauthenticated resource exhaustion
  // (each call runs a full MCTS search). Expert AI falls back gracefully in useAI.ts.
  const supabase = await getAuthedClient(req);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (isRateLimited(user.id)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  try {
    const body: MoveRequest = await req.json();
    const { board, player, players, phase } = body;

    if (!isValidBoard(board)) {
      return NextResponse.json({ error: 'Invalid board' }, { status: 400 });
    }
    if (!player || !VALID_COLORS.has(player)) {
      return NextResponse.json({ error: 'Invalid player' }, { status: 400 });
    }
    if (!Array.isArray(players) || players.length !== 2 || !players.every(p => VALID_COLORS.has(p))) {
      return NextResponse.json({ error: 'Invalid players' }, { status: 400 });
    }

    const handicaps: Handicaps = {};
    if (body.handicaps && typeof body.handicaps === 'object') {
      for (const p of players) {
        const h = (body.handicaps as Record<string, unknown>)[p];
        if (typeof h === 'number' && h >= 0 && h <= 20) handicaps[p] = h;
      }
    }

    const opponent = players.find(p => p !== player)!;

    if (phase === 'placing') {
      const { place, value } = await netPlacement(board, player, opponent, players);
      return NextResponse.json({ place, value });
    }

    const result = await mctsMove(board, player, opponent, players, handicaps);

    if (!result) {
      return NextResponse.json({ error: 'No valid move found' }, { status: 422 });
    }

    return NextResponse.json({ action: result.action, value: result.value });
  } catch (err) {
    console.error('AI move error:', err);
    return NextResponse.json({ error: 'AI inference failed' }, { status: 500 });
  }
}
