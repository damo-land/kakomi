import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const admin = createAdminClient();

  // Get current user (if signed in) to exclude from count
  let currentUserId: string | null = null;
  try {
    const supabase = await getAuthedClient(request);
    const { data: { user } } = await supabase.auth.getUser();
    currentUserId = user?.id ?? null;
  } catch {
    // Not signed in — count everyone
  }

  let query = admin
    .from('matchmaking_queue')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'waiting');

  if (currentUserId) {
    query = query.neq('user_id', currentUserId);
  }

  const { count, error } = await query;

  if (error) {
    return NextResponse.json({ count: 0 });
  }

  return NextResponse.json({ count: count ?? 0 });
}
