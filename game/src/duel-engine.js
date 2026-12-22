// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules: 30 orders, size 1-5, ceiling 8-28, each bot starts a leg with 24
// capacity. A bid must be an integer above cost (3 per unit), at or below
// the ceiling, with enough capacity left. Lowest valid bid wins; equal
// bids go to Seat 1 (fixed seat priority). The winner spends the capacity
// and earns bid - cost. The same 30 orders are played twice, seats swapped.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seedText) {
  let a = hashSeed(seedText) || 1;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rand = seededRandom("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const cost = COST_PER_UNIT * size;
    // Ceilings sit 8..28; most leave a real margin, a few are so low that
    // no bid above cost fits and the order goes to nobody.
    let ceiling;
    if (rand() < 0.1) ceiling = Math.max(8, cost - 1 - Math.floor(rand() * 3));
    else ceiling = Math.min(28, Math.max(8, cost + 2 + Math.floor(rand() * 12)));
    orders.push({ index: i + 1, size, ceiling, cost });
  }
  return orders;
}

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling
    && capacityLeft >= order.size;
}

export function explainOrder(entry) {
  const { order, bidSeat1, bidSeat2, winnerSeat } = entry;
  if (winnerSeat === null) {
    if (order.ceiling <= order.cost) {
      return `Ceiling ${order.ceiling} is not above cost ${order.cost}, so no valid bid exists. Nobody wins order ${order.index}.`;
    }
    return `No valid bid on order ${order.index} (passes or bids outside ${order.cost + 1}-${order.ceiling}). Nobody wins it.`;
  }
  const winBid = winnerSeat === 1 ? bidSeat1 : bidSeat2;
  const loseBid = winnerSeat === 1 ? bidSeat2 : bidSeat1;
  if (loseBid === null || !isValidBid(loseBid, order, 99)) {
    return `Seat ${winnerSeat} wins order ${order.index}: its bid ${winBid} is the only valid bid (above cost ${order.cost}, at most ceiling ${order.ceiling}).`;
  }
  if (winBid === loseBid) {
    return `Equal bids of ${winBid} on order ${order.index}: fixed seat priority gives it to Seat 1.`;
  }
  return `Seat ${winnerSeat} wins order ${order.index}: lowest valid bid ${winBid} beats ${loseBid}. Profit ${winBid - order.cost} on ${order.size} capacity.`;
}

function playLeg(seed, leg, orders, seat1Bot, seat2Bot) {
  const state = {
    seat1: { bot: seat1Bot, capacityLeft: START_CAPACITY, score: 0, won: 0 },
    seat2: { bot: seat2Bot, capacityLeft: START_CAPACITY, score: 0, won: 0 },
  };
  const entries = [];
  for (const order of orders) {
    const bids = {};
    for (const seat of [1, 2]) {
      const side = seat === 1 ? state.seat1 : state.seat2;
      const visibleState = {
        order: { index: order.index, size: order.size, ceiling: order.ceiling },
        cost: order.cost,
        capacityLeft: side.capacityLeft,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        score: side.score,
        leg,
        seat,
        random: seededRandom(`${seed}:leg${leg}:seat${seat}:order${order.index}:${side.bot.id}`),
      };
      let bid = null;
      try { bid = side.bot.bid(visibleState); } catch { bid = null; }
      bids[seat] = isValidBid(bid, order, side.capacityLeft) ? bid : null;
    }
    let winnerSeat = null;
    if (bids[1] !== null && bids[2] !== null) winnerSeat = bids[1] <= bids[2] ? 1 : 2;
    else if (bids[1] !== null) winnerSeat = 1;
    else if (bids[2] !== null) winnerSeat = 2;
    if (winnerSeat !== null) {
      const side = winnerSeat === 1 ? state.seat1 : state.seat2;
      side.capacityLeft -= order.size;
      side.score += bids[winnerSeat] - order.cost;
      side.won += 1;
    }
    const entry = {
      leg, order,
      bidSeat1: bids[1], bidSeat2: bids[2], winnerSeat,
      capacitySeat1: state.seat1.capacityLeft,
      capacitySeat2: state.seat2.capacityLeft,
      scoreSeat1: state.seat1.score, scoreSeat2: state.seat2.score,
    };
    entry.why = explainOrder(entry);
    entries.push(entry);
  }
  return { leg, seat1BotId: seat1Bot.id, seat2BotId: seat2Bot.id, entries,
    scoreSeat1: state.seat1.score, scoreSeat2: state.seat2.score,
    wonSeat1: state.seat1.won, wonSeat2: state.seat2.won };
}

export function duelLogHash(log) {
  const text = JSON.stringify(log.legs.map((l) => l.entries.map((e) =>
    [e.order.size, e.order.ceiling, e.bidSeat1, e.bidSeat2, e.winnerSeat])));
  let h1 = hashSeed(log.seed + ":" + text);
  let h2 = hashSeed(text + ":" + log.botAId + ":" + log.botBId);
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 12);
}

// A duel: the same order sequence twice, seats swapped between legs.
// Bot A is Seat 1 in leg 1 and Seat 2 in leg 2, so seat priority is shared.
export function runDuel(seed, botA, botB) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(seed, 1, orders, botA, botB);
  const leg2 = playLeg(seed, 2, orders, botB, botA);
  const scoreA = leg1.scoreSeat1 + leg2.scoreSeat2;
  const scoreB = leg1.scoreSeat2 + leg2.scoreSeat1;
  const log = {
    kind: "botarena-duel-log", version: 1, seed: String(seed),
    botAId: botA.id, botBId: botB.id, botAName: botA.name, botBName: botB.name,
    orders, legs: [leg1, leg2], scoreA, scoreB,
    winner: scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : "draw",
  };
  log.hash = duelLogHash(log);
  return log;
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.kind !== "botarena-duel-log" || !Array.isArray(log.legs)
      || log.legs.length !== 2 || !Array.isArray(log.orders)) {
    throw new Error("Not a BotArena duel log (kind botarena-duel-log, 2 legs).");
  }
  for (const leg of log.legs) {
    if (!Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL) {
      throw new Error("Each leg must hold exactly 30 order entries.");
    }
  }
  if (duelLogHash(log) !== log.hash) {
    throw new Error("Log hash mismatch: this log was edited after the duel.");
  }
  return log;
}
