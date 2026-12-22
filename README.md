# BotArena — a replayable duel arena for autonomous bots

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/m1651/makefun-botarena-2/rank.svg)](https://make.fun/leaderboard)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/m1651/makefun-botarena-2/reward.svg)

Two autonomous bot strategies duel over sealed-bid delivery orders. Watch a duel
live, replay a loss move by move from its seed, run a round-robin leaderboard,
and compare two versions of your bot on identical tasks.

## Open the app

No build step and no network. Serve the `game/` folder with any static server
and open it in desktop Chrome, for example:

```sh
cd game && python3 -m http.server 8000
# then open http://localhost:8000/
```

## The duel rules (exactly as implemented)

- A duel is 30 delivery orders; each needs 1–5 capacity units and has a price
  ceiling of 8–28 points. Each bot starts with 24 capacity units.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, and submit one hidden whole-number bid, or pass.
- A bid is valid only above the bot's cost (3 points per capacity unit), at
  most the ceiling, with enough capacity left.
- The lowest valid bid wins; on equal bids **Seat 1 has priority** (fixed, and
  shown in the app). The winner spends the capacity and earns bid − cost.
- An order with no valid bid goes to nobody.
- The same 30 orders are played twice with the seats swapped, each bot
  starting each leg again with 24 capacity. Higher total wins; equal is a draw.
- The same seed and the same two bots always produce exactly the same duel
  log; the seed and a short hash of the log are shown on Arena and Replay.

Built-in deterministic bots: **Sprint** (bids low, wins volume), **Marge**
(bids for margin), **Taktik v1** (adapts to capacity vs orders left),
**Taktik v2** (reserves capacity for rich orders) and **Zufall-fix** (seeded
pseudo-random).

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 legs) with bids, winner,
   capacity and running score visible.
2. **Replay** — reopen any finished duel from its seed, scrub order by order,
   and read why each order was won or lost. Seed and log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both seat
   orders, with wins/draws/losses, league points (3 per win, 1 per draw) and
   average score.
4. **Version comparison** — run version X and version Y against the same three
   opponents on the same seeds; see the total difference and every order where
   the bid or winner changed.
5. **Developer** — the bot interface plus JSON export/import of a full duel
   log (imports are hash-verified against their seed and bots).

## Bot interface — add your own bot

A bot is a JavaScript function in `game/engine.js`. It receives only the
visible state and returns a whole-number bid, or `null` to pass:

```js
// visibleState = { seed, leg, seat, orderIndex, ordersLeft,
//                  size, ceiling, cost, capacityLeft, myScore }
export function myBot(state) {
  if (state.capacityLeft < state.size) return null; // pass
  const bid = state.cost + 2;                       // above cost…
  return bid <= state.ceiling ? bid : null;         // …at most the ceiling
}
```

Register it in the `BOTS` array in `game/engine.js`
(`{ id: "my-bot", name: "MyBot", blurb: "…", bid: myBot }`) and it appears on
every screen, including the leaderboard. Keep it deterministic (no
`Math.random`, no clock) so replays stay exact — seed any pseudo-randomness
from `state.seed` like Zufall-fix does.

## Repository layout

- `game/` — the app: `index.html`, `style.css`, `app.js` (screens),
  `engine.js` (orders, bots, duel, leaderboard, comparison, log export/import)
- `screenshots/` — real captures of the running app (arena, replay,
  leaderboard, version comparison)
- `main.ts` — Node 22 program that copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `LICENSE` — MIT

Original work, no third-party libraries, no network requests, no tracking.
