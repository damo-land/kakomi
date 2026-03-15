# Wall Go

A territory-claiming board game inspired by the "Wall Go" (벽바둑) game from
The Devil's Plan Season 2. Built with Next.js 16, React 19, TypeScript,
and Tailwind CSS v4.

## Commands

- `npm run dev` — start dev server
- `npm run build` — production build (use to verify changes compile)
- `npm run lint` — run ESLint

## Architecture

Single-page client-side app. No backend, no database.

- `src/lib/types.ts` — core types, PlayerColor, PLAYER_CONFIG, GameState
- `src/utils/` — pure functions: board, move, wall, territory, game logic
- `src/store/gameStore.ts` — useReducer-based state management
- `src/hooks/useTimer.ts` — turn timer with pause support
- `src/components/` — React components (Game is the root)

## Game rules

Players move stones and build walls on a grid to claim territory.
Each turn: select a stone → move 0-2 steps → place a wall.
Game ends when all empty cells belong to someone's territory.

## Working with the user

- Implement exactly what the user describes. Do not reinterpret, "improve", or restructure their layout/design instructions.
- If you believe the user's approach has issues, ask for permission before changing anything — do not silently deviate.
- When the user says "3 columns", implement 3 columns. When they say "top bar", implement a top bar. Take descriptions literally.

## Style conventions

- Sentence case for all UI text (European style), not Title Case
- Dark theme with zinc backgrounds
- Player colours: rose (R), indigo (B), emerald (G), amber (Y)
- All player-specific colours come from PLAYER_CONFIG in types.ts
