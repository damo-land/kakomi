# Local verification — before going native

## A. Bearer auth (automated — already passing)
Confirms the cross-origin token path: no token → 401, valid token → 200 + RLS write.
Creates and cleans up a throwaway user. Needs a running local Next API.

```bash
# terminal 1 — Next API
npm run dev                       # http://localhost:3000

# terminal 2 — run the check (from repo root)
export SB_URL=$(grep '^NEXT_PUBLIC_SUPABASE_URL=' .env | cut -d= -f2-)
export SB_ANON=$(grep '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' .env | cut -d= -f2-)
export SB_SECRET=$(grep '^SUPABASE_SECRET_KEY=' .env | cut -d= -f2-)
export API=http://localhost:3000
node spa/verify-bearer.mjs        # → BEARER VERIFY: PASS
```

## B. Two-client online multiplayer (manual)
Confirms realtime move sync + Bearer API (matchmaking/invite/rematch/complete) from the SPA.

1. Start the API: `npm run dev` (root → :3000).
2. Start the SPA pointed at it:
   ```bash
   cd spa
   VITE_API_BASE_URL=http://localhost:3000 npm run dev   # :5173
   ```
   (CORS already allows http://localhost:5173.)
3. Open `http://localhost:5173` in **two separate browsers** (or one normal + one incognito —
   they need different sessions).
4. Sign in as two different accounts (email+password is simplest locally; Google/Apple
   need the provider redirect configured for localhost).
5. Create a match: in browser A, New match → online → copy the invite link; open it in browser B.
6. Play a few turns. Verify:
   - Moves appear in the other browser within ~1s (realtime broadcast).
   - Network tab: `/api/games/invite`, `/api/games/invite/join`, `/api/games/complete`,
     `/api/games/notify-turn` return 200 (notify-turn no-ops without FCM but returns ok).
   - Finish a game → ratings update (rating change shown); leaderboard reflects it.
   - Disconnect/reconnect one browser mid-game → it recovers missed moves.

## C. Account deletion (manual)
Profile → Danger zone → Delete account → confirm. The account, profile, and ratings are
removed; you're signed out. Past games remain but are unlinked.

Once A + B + C look good, proceed to the native build (see NATIVE_SETUP.md / PHASE8_RUNBOOK.md).
