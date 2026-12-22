# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Capybaraooz/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Capybaraooz/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a complete browser app where autonomous bot strategies duel over sealed-bid
delivery orders. Watch a duel order by order, replay a loss from its seed with a per-order
explanation, run a round-robin league of the built-in bots, and compare two versions of your
own bot on identical opponents and seeds. No libraries, no network requests: plain ES modules
under `game/`, driven by one deterministic engine (`game/src/duel-engine.js`).

## The duel

- 30 delivery orders, each 1–5 capacity units with a price ceiling of 8–28 points.
- Each bot starts each leg with 24 capacity units. Cost is 3 points per unit.
- On every order both bots submit one hidden integer bid, or pass. A bid is valid only above
  cost, not above the ceiling, and with enough capacity left.
- The lowest valid bid wins; equal bids go to Seat 1 (fixed seat priority). The winner spends
  the capacity and earns `bid − cost`. An order with no valid bid goes to nobody.
- The same 30 orders are played twice with the seats swapped. Higher total wins; equal is a draw.
- The same seed and the same two bots always produce the same duel log; the seed and a short
  log hash are shown in the Arena and in large type on the Replay screen.

Built-in bots: **Sprint** (low bids, wins volume), **Marge** (bids for margin), **Taktik v1**
(flat mid bid), **Taktik v2** (adapts to capacity and orders left), **Zufall-fix** (seeded
pseudo-random) and **Depot** (hoards capacity for small, rich orders).

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static HTTP server over `game/` works too. Deep links: `?screen=replay&seed=arena-42&rstep=38`.

Hand-in check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and
`screenshots/` to `out/` and writes `out/dossier.json`.

## The bot interface

A bot is a JavaScript object with one function. On every order the engine calls `bid(state)`
with only what that bot may see — the order size, the price ceiling and its own remaining
capacity, plus orders left, its score, and a seeded `random()` that is identical on replay:

```js
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "What it tries to do.",
  bid(state) {
    const { order, cost, capacityLeft, ordersLeft } = state;
    if (capacityLeft < order.size) return null;   // pass
    if (order.ceiling - cost < 3) return null;    // margin too thin
    return cost + 2;  // hidden integer bid: above cost, at most the ceiling
  },
};
```

## Add a bot

Append your bot object to `REFERENCE_BOTS` in `game/src/reference-bots.js`. It then appears in
every picker, the round-robin leaderboard and the version comparison. The Developer tab in the
app also registers a parameterised custom bot at runtime, and exports/imports a full duel log
as JSON (import verifies the log hash, so an edited log is refused).

---

<sub>Entered on [make.fun](https://make.fun/?ref=n97w7v5p&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
