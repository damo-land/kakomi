# Wall Go — Design System Handoff

**For Claude Code working on `damo-land/wall-go`**

This package migrates the **"Hall of Stones"** design system into the existing Next.js 16 / Tailwind v4 codebase. The aesthetic direction is dark-first with Japanese craft accents (ritual gold, 囲 kanji mark, Noto Serif JP for ritual moments), 4-player ready (Vermilion 朱 / Indigo 藍 / Moss 苔 / Amber 琥), and architectural walls instead of glossy ones.

The current code is already 80% aligned — same player identities (R/B/G/Y), same dark-zinc base, same 4-player structure. These changes layer refinement and ritual on top without reshaping game logic.

---

## 0. Ground rules

- **Do not change game logic, state, or type shapes** outside `PLAYER_CONFIG`. All edits below are presentational.
- **Player keys stay `R | B | G | Y`** — only the display layer changes (`displayName`, `kanji`, visual tuning).
- **Sentence case everywhere** per existing `CLAUDE.md` — no title case in UI copy.
- Tailwind v4 uses CSS-first config via `@theme inline` in `globals.css`. Adding tokens there auto-generates utility classes (e.g. `--color-accent` → `bg-accent`, `text-accent`).
- Do not silently restructure layouts the user hasn't approved. For any page redesign in section 6, read the existing file first, ask the user if a scope is ambiguous, then edit.

---

## 1. Migration order (ship in this sequence)

| # | Change | Files | Why in this order |
|---|---|---|---|
| 1 | Tokens + fonts | `src/app/globals.css`, `src/app/layout.tsx` | Foundation. Everything else references these. |
| 2 | `PLAYER_CONFIG` tuning | `src/lib/types.ts` | Unlocks refined stone/wall color across every component with zero component edits. |
| 3 | Stone + Wall visuals | `src/components/Cell.tsx` | Biggest visible change. Matte stones, thicker architectural walls. |
| 4 | Turn indicator | `src/components/Board.tsx` | Gold ring replaces the player-colored pulse. |
| 5 | Nav mark | `src/components/NavShell.tsx` | Add 囲 kanji and Noto Serif JP wordmark. |
| 6 | Info/HUD components | `src/components/InfoPanel.tsx`, `TimerBar.tsx`, `GameOverPanel.tsx` | Apply new type + spacing rhythm. |
| 7 | Pages | `src/app/play/page.tsx`, `src/app/leaderboard/page.tsx`, `src/app/profile/page.tsx` | Section 6 below has per-page guidance. |

Verify each step with `npm run build` before the next.

---

## 2. File: `src/app/globals.css` — full replacement

Replace the existing `globals.css` with this. Keeps all your existing keyframes; adds the Hall of Stones tokens into Tailwind v4's `@theme inline` block so utilities like `bg-surface-raised`, `text-ink-3`, `border-ink-rule`, `bg-accent` auto-generate.

```css
@import "tailwindcss";

:root {
  /* Surfaces — dark-first, warm ink undertone */
  --surface-void:    oklch(0.08 0.008 160);
  --surface-base:    oklch(0.14 0.010 160);
  --surface-raised:  oklch(0.18 0.012 160);
  --surface-sunken:  oklch(0.11 0.010 160);
  --surface-overlay: oklch(0.22 0.014 160);
  --surface-board:   oklch(0.20 0.015 155);

  /* Ink — text + borders */
  --ink-1: oklch(0.96 0.008 85);
  --ink-2: oklch(0.78 0.010 85);
  --ink-3: oklch(0.58 0.010 85);
  --ink-4: oklch(0.42 0.010 85);
  --ink-rule: oklch(0.28 0.008 160);
  --ink-rule-strong: oklch(0.35 0.010 160);

  /* Players — refined OKLCH, all ~0.62 L / 0.15 C for equal weight */
  --p-vermilion: oklch(0.64 0.175 25);
  --p-indigo:    oklch(0.58 0.160 265);
  --p-moss:      oklch(0.62 0.120 155);
  --p-amber:     oklch(0.72 0.140 75);

  --p-vermilion-dim: oklch(0.35 0.100 25);
  --p-indigo-dim:    oklch(0.32 0.090 265);
  --p-moss-dim:      oklch(0.34 0.070 155);
  --p-amber-dim:     oklch(0.40 0.080 75);

  /* Ritual gold — sparse, turn indicator + wins only */
  --accent: oklch(0.78 0.100 78);
  --accent-dim: oklch(0.55 0.070 78);

  /* Semantic — restrained */
  --sem-win:   oklch(0.72 0.130 135);
  --sem-warn:  oklch(0.75 0.140 70);
  --sem-error: oklch(0.62 0.170 25);
  --sem-info:  oklch(0.68 0.100 230);

  /* Shadows — ink-tinted, matte */
  --sh-stone: 0 1px 0 rgba(0,0,0,0.4), 0 4px 10px rgba(0,0,0,0.5);
  --sh-stone-inset: inset 0 -2px 3px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06);
  --sh-glow-turn: 0 0 0 2px oklch(0.78 0.100 78 / 0.35), 0 0 18px oklch(0.78 0.100 78 / 0.22);

  /* Legacy — keep for compat */
  --background: var(--surface-void);
  --foreground: var(--ink-1);
}

@theme inline {
  /* Expose tokens as Tailwind utilities */
  --color-background: var(--background);
  --color-foreground: var(--foreground);

  --color-surface-void:    var(--surface-void);
  --color-surface-base:    var(--surface-base);
  --color-surface-raised:  var(--surface-raised);
  --color-surface-sunken:  var(--surface-sunken);
  --color-surface-overlay: var(--surface-overlay);
  --color-surface-board:   var(--surface-board);

  --color-ink-1: var(--ink-1);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);
  --color-ink-4: var(--ink-4);
  --color-ink-rule: var(--ink-rule);
  --color-ink-rule-strong: var(--ink-rule-strong);

  --color-p-vermilion: var(--p-vermilion);
  --color-p-indigo:    var(--p-indigo);
  --color-p-moss:      var(--p-moss);
  --color-p-amber:     var(--p-amber);

  --color-accent:     var(--accent);
  --color-accent-dim: var(--accent-dim);

  --color-sem-win:   var(--sem-win);
  --color-sem-warn:  var(--sem-warn);
  --color-sem-error: var(--sem-error);
  --color-sem-info:  var(--sem-info);

  --font-sans:  var(--font-noto-sans);
  --font-mono:  var(--font-noto-mono);
  --font-serif: var(--font-noto-serif-jp);

  --animate-pulse-slow: pulse-slow 2s ease-in-out infinite;
  --animate-pulse-fast: pulse-fast 1s ease-in-out infinite;
  --animate-stone-pop: stone-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  --animate-wall-set: wall-set 0.18s cubic-bezier(0.2, 0.6, 0.2, 1) both;
  --animate-fade-in: fade-in 0.3s ease-out both;
  --animate-dialog-in: dialog-in 0.25s ease-out both;
  --animate-ring-pulse: ring-pulse 2.5s ease-in-out infinite;
}

body {
  background: var(--surface-void);
  color: var(--ink-1);
  font-family: var(--font-noto-sans), sans-serif;
}

dialog::backdrop {
  background: oklch(0.05 0.008 160 / 0.7);
  backdrop-filter: blur(4px);
}

/* Keyframes — keep existing + add wall-set */
@keyframes stone-pop {
  0%   { transform: scale(0);    opacity: 0; }
  60%  { transform: scale(1.12); }
  100% { transform: scale(1);    opacity: 1; }
}

@keyframes wall-set {
  from { transform: scaleX(0); opacity: 0; }
  to   { transform: scaleX(1); opacity: 1; }
}

@keyframes fade-in {
  from { opacity: 0; transform: translateY(-4px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes dialog-in {
  from { opacity: 0; transform: scale(0.96); }
  to   { opacity: 1; transform: scale(1); }
}

@keyframes pulse-slow {
  0%, 100% { opacity: 0.2; }
  50%      { opacity: 0.4; }
}

@keyframes pulse-fast {
  0%, 100% { opacity: 0.3; }
  50%      { opacity: 0.6; }
}

@keyframes ring-pulse {
  0%, 100% { box-shadow: 0 0 0 0 var(--ring-color, oklch(0.78 0.100 78 / 0.35)); }
  50%      { box-shadow: 0 0 16px 4px var(--ring-color, oklch(0.78 0.100 78 / 0.35)); }
}

.scrollbar-subtle {
  scrollbar-width: thin;
  scrollbar-color: oklch(0.35 0.010 160 / 0.5) transparent;
}
.scrollbar-subtle::-webkit-scrollbar { width: 4px; }
.scrollbar-subtle::-webkit-scrollbar-track { background: transparent; }
.scrollbar-subtle::-webkit-scrollbar-thumb {
  background: oklch(0.35 0.010 160 / 0.5);
  border-radius: 2px;
}
```

---

## 3. File: `src/app/layout.tsx` — add Noto Serif JP

Add the Noto Serif JP font loader alongside the existing Noto Sans / Noto Mono. Keep whatever variable naming pattern the file already uses — below is the *delta*.

```diff
- import { Noto_Sans, Noto_Sans_Mono } from 'next/font/google';
+ import { Noto_Sans, Noto_Sans_Mono, Noto_Serif_JP } from 'next/font/google';

  const notoSans = Noto_Sans({
    variable: '--font-noto-sans',
    subsets: ['latin'],
  });

  const notoMono = Noto_Sans_Mono({
    variable: '--font-noto-mono',
    subsets: ['latin'],
  });

+ const notoSerifJp = Noto_Serif_JP({
+   variable: '--font-noto-serif-jp',
+   weight: ['400', '500', '700'],
+   subsets: ['latin'],
+ });

  // in the <html> className:
-   className={`${notoSans.variable} ${notoMono.variable}`}
+   className={`${notoSans.variable} ${notoMono.variable} ${notoSerifJp.variable}`}
```

Use `font-serif` in components for ritual moments only (hero section titles, game-end panel, brand mark). Default body stays `font-sans`.

---

## 4. File: `src/lib/types.ts` — `PLAYER_CONFIG`

Replace only the `PLAYER_CONFIG` constant. Keep `PlayerColor`, `PLAYER_COLORS`, and every other export untouched. Key changes:

- Add `displayName` (Vermilion / Indigo / Moss / Amber) and `kanji` (朱 / 藍 / 苔 / 琥) for UI.
- Keep existing Tailwind class strings (`bg-rose-400`, etc.) — Cell/Board still work while you migrate.
- Add new `stoneClass` and `wallClass` that use the new tokens (`bg-p-vermilion`, `bg-p-indigo`, …) — components will switch to these in step 5.
- Update `ringRgba` to the gold ring, not per-player, so the board pulse becomes gold for the active turn.

```ts
export const PLAYER_CONFIG: Record<PlayerColor, {
  name: string;            // kept for backward compat; = displayName
  displayName: string;     // "Vermilion" | "Indigo" | "Moss" | "Amber"
  kanji: string;           // "朱" | "藍" | "苔" | "琥"
  bg: string;              // legacy Tailwind class
  stoneClass: string;      // new — for Cell stone
  wallClass: string;       // new — for Cell wall overlay
  shadow: string;
  text: string;
  textBright: string;
  borderActive: string;
  wallBg: string;          // legacy
  wallBtn: string;
  dotBg: string;
  rgba: string;
  ringRgba: string;        // now gold across the board — see note
}> = {
  R: {
    name: 'Vermilion',
    displayName: 'Vermilion',
    kanji: '朱',
    bg: 'bg-rose-400',
    stoneClass: 'bg-p-vermilion',
    wallClass: 'bg-p-vermilion',
    shadow: 'shadow-rose-500/30',
    text: 'text-p-vermilion',
    textBright: 'text-rose-300',
    borderActive: 'border-p-vermilion/50 ring-1 ring-p-vermilion/30',
    wallBg: 'bg-p-vermilion',
    wallBtn: 'bg-p-vermilion/80 hover:bg-p-vermilion border-p-vermilion/60',
    dotBg: 'bg-p-vermilion/50',
    rgba: 'oklch(0.64 0.175 25 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  B: {
    name: 'Indigo',
    displayName: 'Indigo',
    kanji: '藍',
    bg: 'bg-indigo-400',
    stoneClass: 'bg-p-indigo',
    wallClass: 'bg-p-indigo',
    shadow: 'shadow-indigo-500/30',
    text: 'text-p-indigo',
    textBright: 'text-indigo-300',
    borderActive: 'border-p-indigo/50 ring-1 ring-p-indigo/30',
    wallBg: 'bg-p-indigo',
    wallBtn: 'bg-p-indigo/80 hover:bg-p-indigo border-p-indigo/60',
    dotBg: 'bg-p-indigo/50',
    rgba: 'oklch(0.58 0.160 265 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  G: {
    name: 'Moss',
    displayName: 'Moss',
    kanji: '苔',
    bg: 'bg-emerald-400',
    stoneClass: 'bg-p-moss',
    wallClass: 'bg-p-moss',
    shadow: 'shadow-emerald-500/30',
    text: 'text-p-moss',
    textBright: 'text-emerald-300',
    borderActive: 'border-p-moss/50 ring-1 ring-p-moss/30',
    wallBg: 'bg-p-moss',
    wallBtn: 'bg-p-moss/80 hover:bg-p-moss border-p-moss/60',
    dotBg: 'bg-p-moss/50',
    rgba: 'oklch(0.62 0.120 155 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  Y: {
    name: 'Amber',
    displayName: 'Amber',
    kanji: '琥',
    bg: 'bg-amber-400',
    stoneClass: 'bg-p-amber',
    wallClass: 'bg-p-amber',
    shadow: 'shadow-amber-500/30',
    text: 'text-p-amber',
    textBright: 'text-amber-300',
    borderActive: 'border-p-amber/50 ring-1 ring-p-amber/30',
    wallBg: 'bg-p-amber',
    wallBtn: 'bg-p-amber/80 hover:bg-p-amber border-p-amber/60',
    dotBg: 'bg-p-amber/50',
    rgba: 'oklch(0.72 0.140 75 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
};
```

**Note on `rgba` field:** current consumers concatenate strings like `` `${rgba} 0.25)` `` — the shape stays identical (`oklch(... / 0.25)`) so callers don't need to change. Verify `Cell.tsx` territory shading renders correctly after this edit.

**Note on ring:** `ringRgba` now returns gold for every player. The board pulse is now "whose turn is it" as spotlight, not player tint. If you want a per-player fallback, swap back on a per-call basis — but the design intent is **gold = active, player color = identity**, never mixed.

---

## 5. File: `src/components/Cell.tsx` — stones + walls

Two changes. Both presentational.

### 5a. Stone — matte, flat color, no radial gradient

Replace the stone `<button>` with:

```tsx
{cell.stone && (
  <button
    onClick={isClickable ? onCellClick : undefined}
    className={`rounded-full transition-all duration-300 flex items-center justify-center animate-stone-pop
      ${PLAYER_CONFIG[cell.stone].stoneClass}
      ${isSelected ? 'scale-110 ring-2 ring-accent/70' : ''}
      ${isClickable ? 'hover:scale-110 cursor-pointer hover:brightness-110' : 'cursor-default'}
    `}
    style={{
      width: '65%',
      height: '65%',
      minWidth: 20, minHeight: 20, maxWidth: 52, maxHeight: 52,
      boxShadow: '0 1px 0 rgba(0,0,0,0.4), 0 4px 10px rgba(0,0,0,0.5), inset 0 -2px 3px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)',
    }}
  />
)}
```

Key differences from current:
- Dropped `shadow-lg` + `PLAYER_CONFIG[...].shadow` — the inline `boxShadow` replaces both (matte lacquer, no glossy ring).
- Uses `stoneClass` (flat `bg-p-vermilion`) instead of `bg` (`bg-rose-400`).
- Selected ring is `ring-accent/70` (gold), not `ring-white/50` — emphasises "you picked this one" with the arena spotlight.

### 5b. Walls — 5px thick, inlaid, no shadow

Replace the four wall overlay divs:

```tsx
{walls.top.owner && walls.top.owner !== 'edge' && (
  <div className={`absolute -top-[2px] left-1.5 right-1.5 h-[5px] ${PLAYER_CONFIG[walls.top.owner].wallClass} rounded-sm z-10 pointer-events-none animate-wall-set origin-left`} />
)}
{walls.bottom.owner && walls.bottom.owner !== 'edge' && (
  <div className={`absolute -bottom-[2px] left-1.5 right-1.5 h-[5px] ${PLAYER_CONFIG[walls.bottom.owner].wallClass} rounded-sm z-10 pointer-events-none animate-wall-set origin-left`} />
)}
{walls.left.owner && walls.left.owner !== 'edge' && (
  <div className={`absolute top-1.5 -left-[2px] bottom-1.5 w-[5px] ${PLAYER_CONFIG[walls.left.owner].wallClass} rounded-sm z-10 pointer-events-none animate-wall-set origin-top`} style={{transformOrigin: 'top'}} />
)}
{walls.right.owner && walls.right.owner !== 'edge' && (
  <div className={`absolute top-1.5 -right-[2px] bottom-1.5 w-[5px] ${PLAYER_CONFIG[walls.right.owner].wallClass} rounded-sm z-10 pointer-events-none animate-wall-set origin-top`} style={{transformOrigin: 'top'}} />
)}
```

Key differences:
- Height 3px → 5px. Walls are first-class citizens of the game, not decorative trim.
- `rounded-full` → `rounded-sm` — architectural, not piped.
- No more shadow/glow; flat color reads better against the dark board.
- `animate-wall-set` scales the wall in from its mounting edge (180ms, ink ease). Walls *set*, they don't pop.

### 5c. Background + border tweaks

On the cell wrapper div, swap:

- `bg-zinc-800` → `bg-surface-board`
- `bg-zinc-700/60` (selected) → `bg-surface-overlay`
- `border-zinc-700/50` → `border-ink-rule`
- `hover:bg-zinc-700/40` → `hover:bg-surface-overlay`

Territory shading uses `PLAYER_CONFIG[...].rgba` which now returns OKLCH — verify in dev.

---

## 6. File: `src/components/Board.tsx` — gold turn ring

Minimal edit. In the outer board div:

- `bg-zinc-900 border border-zinc-700/50` → `bg-surface-sunken border border-ink-rule`
- `text-zinc-500` label class → `text-ink-4`

`ringRgba` in `PLAYER_CONFIG` now returns gold, so the `animate-ring-pulse` automatically renders the gold turn spotlight. No other change needed.

---

## 7. File: `src/components/NavShell.tsx` — brand mark

Replace whatever wordmark exists with:

```tsx
<Link href="/" className="flex items-center gap-2.5">
  <span className="font-serif text-accent text-2xl leading-none">囲</span>
  <span className="font-serif text-ink-1 text-lg font-medium tracking-tight">Wall Go</span>
</Link>
```

Notes:
- The 囲 kanji means *to surround* — the verb of Go itself. Used as brand mark in ritual gold.
- Never recolor outside `accent` / `ink-1`. Never tilt, stretch, or wrap in a box.
- 24px at nav scale; bumps to 96px on landing, 180px as background kanji on game-end.

---

## 8. Components — `InfoPanel`, `TimerBar`, `GameOverPanel`

General rules, applied consistently:

- Headings (panel titles, "Game over", etc.) → `font-serif font-medium tracking-tight text-ink-1`
- Body → `text-ink-2`, muted → `text-ink-3`, disabled → `text-ink-4`
- Labels (eyebrows, "Your time", "Move history") → `font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3`
- Surface backgrounds → `bg-surface-raised` with `border-ink-rule` (was `bg-zinc-800 border-zinc-700`)
- Numerics (scores, timers, coordinates) → `font-mono tabular-nums`
- Progress bars → track `bg-surface-sunken`, fill `bg-accent`
- Active player HUD card → `bg-accent/8 border-accent-dim` (was player-tinted border)
- Stone chip next to player name → `<div class="w-7 h-7 rounded-full bg-p-[vermilion|indigo|moss|amber]" style={{boxShadow: ...stone shadow...}}>` (same shadow recipe as section 5a)

### Phase banner pattern

Current phase display ("Placement phase", "Red: place a stone") should become a single banner:

```tsx
<div className="flex items-center gap-3 px-5 py-2.5 bg-surface-sunken border border-ink-rule rounded-md">
  <span className="w-2 h-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
  <strong className="font-serif font-medium text-xl text-ink-1">Move & build</strong>
  <span className="text-sm text-ink-3">
    {PLAYER_CONFIG[currentPlayer].displayName} · move up to 2 cells, then place one wall
  </span>
  <span className="ml-auto font-mono text-[11px] tracking-[0.1em] uppercase text-ink-4">
    Turn {turn} / {estimatedMaxTurn}
  </span>
</div>
```

### GameOverPanel

Lean on ritual typography. The current winner-announce needs to feel ceremonial:

```tsx
<div className="text-center py-8 relative overflow-hidden">
  <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[240px] font-serif text-surface-raised leading-none pointer-events-none select-none">囲</span>
  <div className="relative">
    <div className="font-mono text-[11px] tracking-[0.14em] uppercase text-accent-dim mb-2">Match complete</div>
    <h2 className="font-serif font-medium text-4xl tracking-tight text-ink-1">
      {PLAYER_CONFIG[winner].displayName} surrounds the board.
    </h2>
    <p className="text-ink-2 mt-2">{scoreSummary}</p>
  </div>
</div>
```

---

## 9. Pages — redesign specs

These are the bigger wins. For each page: read the current file, match the structure you find, apply the visual + layout guidance below. Do not invent new features; no filler content.

### 9a. `src/app/play/page.tsx` — lobby / mode picker

**Intent:** this is the *room the player walks into every session*. It should feel like a quiet dojo with three pedestals, not a SaaS dashboard.

**Layout:**
- Two-column: 260px left sidebar (brand + nav + friends + user card at bottom) + fluid main.
- Main column starts with an eyebrow (`囲 · Evening session` — time-of-day aware), serif greeting (`Good evening, damo.`), one line of prose (`Three matches queued near your rating. The board is waiting.`), primary CTA cluster.
- Three **mode tiles** in a grid: Duel (2p) · Trial (3p) · Council (4p). Council tile gets `border-accent-dim` and a `signature` eyebrow in gold mono caps.

**Mode tile anatomy:**
```
[row of small colored stones showing player count]
<serif h4>Duel · 7×7</serif h4>
<sub>The classic — two minds, one board.</sub>
────── hairline ──────
Avg 6 min   Queue ~18s   Rated ±40
```

Tile hover: border steps from `ink-rule` → `ink-rule-strong`, `translateY(-1px)`. 120ms ink ease.

**Below mode tiles:** two-column "Resume" + "Daily puzzle" cards. Resume only renders if `useGameRecorder` reports an active game — no placeholder copy when empty.

**Do not:** add testimonials, stats banners, hero screenshots, or any content that isn't already in the app's state. The restraint *is* the design.

### 9b. `src/app/leaderboard/page.tsx`

**Intent:** a ranked scroll. Ledger-like rhythm.

- Masthead: serif `Leaderboard`, eyebrow `CURRENT SEASON · APRIL 2026`, small segmented control (All · Duel · Trial · Council).
- Table rows: 64px tall. Columns: rank · identicon + name · rating (mono tabular) · record (W-L-D) · best stone (kanji + name) · trend sparkline.
- Top 3 rows get a left-border treatment: `border-l-2 border-accent` for #1, `border-accent-dim` for #2 and #3. Numeric rank in serif 32px on rank column for top 3, sans for the rest.
- Hover row: `bg-surface-raised`.
- Current user's row is sticky pinned at bottom of viewport with `border-y border-accent-dim` so they can always see their own position.

### 9c. `src/app/profile/[username]/page.tsx` + `src/app/profile/page.tsx`

**Intent:** a player's dossier. Ritual in framing, data-rich in body.

Header block:
- Left: 96px identicon over a subtle seigaiha pattern background.
- Right: serif display name, below it the user's **assigned stone** rendered full size with `kanji` label (e.g. `朱 Vermilion`). Below that: rating, join date, record, in small mono caps.
- Far right: single CTA `Challenge` (if not self) or `Settings` (if self).

Body tabs: `Overview` · `Games` · `Stats`. Use a hairline-underlined tab (no pill, no fill), active tab text `text-ink-1` with a 1px `border-accent` underline; inactive `text-ink-3`.

**Overview** = three cards: rating curve (existing `RatingChart.tsx`), territory-per-game histogram, recent-games list (existing `GameHistory.tsx`).

Apply the component rules from section 8 — labels in mono caps, headings in serif, numerics tabular.

### 9d. `src/app/play/[gameId]/page.tsx` — in-game screen

**Intent:** the board is the star. Peripheral chrome is whispered.

Three-column layout on desktop:
- **Left (240px):** `Players · N` label, stacked player HUD cards (see section 8), spacer, at-bottom `Offer draw` + `Resign` actions.
- **Center:** phase banner (sticky top of column), board, move-pair toolbar below (`↶ Undo` `↷ Redo` · pending-move readout).
- **Right (300px):** `Your time` timer card (with progress bar), `Move history` card (scrollable, mono, 4-column grid by player), `Territory · est.` card with per-player counts.

Background flourish: a large faded 囲 kanji in `text-surface-raised` at 240px, bottom-right, behind everything else. Adds ritual depth without drawing focus.

Never colorize the whole UI by active player. The board's gold ring-pulse is the *only* turn signal that changes color. Everything else stays ink-neutral.

---

## 10. QA checklist

- [ ] `npm run build` passes after each step.
- [ ] All four player stones look equally weighted on screen (squint test — no single stone jumps out).
- [ ] Walls read as *first-class* game pieces, not trim.
- [ ] Turn ring around the board is **gold**, not player-colored.
- [ ] Brand mark 囲 appears in nav at 24px; grows to hero sizes only on landing/game-end.
- [ ] `Noto Serif JP` actually renders (inspect → `Rendered Fonts` in DevTools) on headings; no system-serif fallback.
- [ ] Mobile: board remains square and readable at 360px. Player HUD stacks vertically. Side panels collapse into bottom sheet.
- [ ] No copy uses Title Case. Sentence case only.

---

## 11. What not to do

- Don't recolor the accent gold per player. It is the arena spotlight; changing it kills the metaphor.
- Don't add player-colored drop shadows on stones. The matte inset is intentional.
- Don't swap `font-serif` for `font-sans` on section headings — the ritual rhythm depends on the mode switch.
- Don't add filler content (testimonials, stats hero banners, landing-page fluff). The restraint is the design.
- Don't rename player keys (`R | B | G | Y`). Only display strings change.

---

## 12. Reference files

Alongside this handoff, the design-system project includes:

- `Wall Go Design System.html` — the full spec document with all tokens, components, board anatomy, and two rendered reference screens (lobby + in-game). View this as the source of truth for any visual ambiguity.
- `tokens.css` — standalone token file (subset of section 2).

If a component doesn't appear in the spec, match the closest pattern there and ask before inventing.

**End of handoff.**
