// End-to-end check of the cross-origin Bearer auth path (Phase 2).
// Creates a throwaway confirmed user via the service key, signs in for a real
// access token, then calls the local Next API with and without the Bearer header.
// Cleans up the user (and any created game) afterwards.
//
// Run with the Supabase creds + a running Next API:
//   SB_URL=... SB_ANON=... SB_SECRET=... API=http://localhost:3000 node verify-bearer.mjs
import { createClient } from '@supabase/supabase-js';

const { SB_URL, SB_ANON, SB_SECRET, API = 'http://localhost:3000' } = process.env;
if (!SB_URL || !SB_ANON || !SB_SECRET) {
  console.error('Missing SB_URL / SB_ANON / SB_SECRET');
  process.exit(2);
}

const stamp = Date.now();
const email = `cap-verify-${stamp}@example.com`;
const password = `Verify-${stamp}!`;
const admin = createClient(SB_URL, SB_SECRET, { auth: { persistSession: false } });

let uid = null;
let gameId = null;
let failed = false;

try {
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  if (cErr) throw new Error('createUser: ' + cErr.message);
  uid = created.user.id;

  const anon = createClient(SB_URL, SB_ANON, { auth: { persistSession: false } });
  const { data: signin, error: sErr } = await anon.auth.signInWithPassword({ email, password });
  if (sErr) throw new Error('signIn: ' + sErr.message);
  const token = signin.session.access_token;

  // 1) No token → expect 401
  const r1 = await fetch(`${API}/api/games/invite`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ board_size: 7, player_count: 2 }),
  });
  const pass1 = r1.status === 401;
  console.log(`[1] no token        → ${r1.status} ${pass1 ? 'PASS (401)' : 'FAIL (expected 401)'}`);

  // 2) Bearer token → expect 200 + gameId (proves token validation + token-scoped RLS insert)
  const r2 = await fetch(`${API}/api/games/invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ board_size: 7, player_count: 2 }),
  });
  const b2 = await r2.json().catch(() => ({}));
  gameId = b2.gameId ?? null;
  const pass2 = r2.status === 200 && !!gameId;
  console.log(`[2] bearer token    → ${r2.status} ${pass2 ? 'PASS (gameId=' + gameId + ')' : 'FAIL ' + JSON.stringify(b2)}`);

  failed = !(pass1 && pass2);
} catch (e) {
  console.error('ERROR:', e.message);
  failed = true;
} finally {
  if (gameId) await admin.from('games').delete().eq('id', gameId).then(() => {}, () => {});
  if (uid) await admin.auth.admin.deleteUser(uid).then(() => {}, () => {});
  console.log('cleaned up test user' + (gameId ? ' + game' : ''));
}

console.log(failed ? '\nBEARER VERIFY: FAIL' : '\nBEARER VERIFY: PASS');
process.exit(failed ? 1 : 0);
