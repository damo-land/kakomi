# Kakomi

Play Wall Go online at **[kakomi.club](https://kakomi.club/)**.

Kakomi is a free web and mobile version of Wall Go (벽바둑), the territory game from The Devil's Plan season 2. 2 to 4 players share a 7×7 board. On your turn you move one of your stones up to two steps, then build a wall next to it. Walls are permanent, and the board slowly splits into closed-off areas. When every area belongs to one player, the game ends and the most territory wins.

You can play locally on one device, online against other people (with ratings and a leaderboard), or against an AI trained through self-play.

- Play: https://kakomi.club/
- Rules: https://kakomi.club/rules
- About: https://kakomi.club/about

## What's in this repo

| Path | What it is |
| --- | --- |
| `src/` | Next.js 16 web app (React 19, TypeScript, Tailwind CSS v4) and its API routes |
| `src/utils/` | Game logic as pure functions: board, moves, walls, territory |
| `src/lib/ai/` | AI players: beginner and advanced run in the browser, expert uses the neural net with MCTS on the server |
| `spa/` | Vite build of the same UI, wrapped with Capacitor for the iOS and Android apps |
| `supabase/migrations/` | Database schema for accounts, online games and ratings |
| `training/` | AlphaZero-style self-play pipeline (Python and PyTorch, with an optional C++ self-play engine) that produces the expert model |
| `scripts/` | Dev tools for simulating games and pitting AI versions against each other |
| `public/wallgo_7x7.onnx` | The current expert model |

## Running it locally

You need Node 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Local games and the beginner and advanced AI work without any setup.

Online play, accounts, ratings and the expert AI (which runs on the server for signed-in players) need a Supabase project. Copy `.env.local.example` to `.env.local`, fill in your project's URL and keys, and apply the SQL files in `supabase/migrations/` in order.

| Variable | Needed for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser access to Supabase |
| `SUPABASE_SECRET_KEY` | Server-side API routes (keep this private) |
| `FCM_SERVICE_ACCOUNT` | Optional, push notifications for the mobile apps |

Other commands:

```bash
npm run build   # production build
npm run lint    # ESLint
```

## Mobile apps

The iOS and Android apps live in `spa/`. They reuse the components and game logic from `src/` and call the hosted API for online play and the expert AI.

```bash
cd spa
npm install
npm run dev        # browser preview on :5173
npm run cap:ios    # build, sync and open in Xcode
```

The SPA reads `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_API_BASE_URL` from `spa/.env.local`. More detail in [`spa/NATIVE_SETUP.md`](spa/NATIVE_SETUP.md).

## The AI

The expert AI is a small ResNet (about 1M parameters) trained from scratch with self-play, using Gumbel AlphaZero search. The network is exported to ONNX. The expert AI runs it on the server with `onnxruntime-node`, and post-game analysis runs it in the browser with `onnxruntime-web`.

To train your own, see [`training/TRAINING.md`](training/TRAINING.md):

```bash
cd training
bash setup.sh
source .venv/bin/activate
python -m pytest tests/ -v
python main.py
```

## Credits

- Wall Go comes from The Devil's Plan season 2 (Netflix). Kakomi is a fan project and is not affiliated with the show or Netflix.
- The training loop in `training/alpha_zero/` is adapted from [alpha-zero-general](https://github.com/suragnair/alpha-zero-general) (MIT).

## License

[AGPL-3.0](LICENSE). If you run a modified version as a public service, you have to share your source code too.
