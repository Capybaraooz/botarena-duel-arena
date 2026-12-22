// BotArena reference bots. A bot is a plain object with a bid(state)
// function: state holds the visible order, its cost, the bot's own
// capacity left, orders left, score and a seeded random() for this order.
// bid returns one hidden integer bid, or null to pass. The engine rejects
// any bid that is not above cost, above the ceiling, or over capacity.

function clampBid(wanted, state) {
  const { order, cost, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  const bid = Math.round(wanted);
  if (bid <= cost || bid > order.ceiling) return null;
  return bid;
}

export const sprintBot = {
  id: "sprint", name: "Sprint", color: "#ffb020",
  blurb: "Bids cost+1 or cost+2 to win volume before capacity runs out.",
  bid(state) {
    const extra = state.order.size >= 4 ? 2 : 1;
    return clampBid(state.cost + extra, state);
  },
};

export const margeBot = {
  id: "marge", name: "Marge", color: "#2dd4bf",
  blurb: "Bids just under the ceiling and passes when the margin is thin.",
  bid(state) {
    const margin = state.order.ceiling - state.cost;
    if (margin < 5) return null;
    return clampBid(state.order.ceiling - 1, state);
  },
};

export const taktikV1Bot = {
  id: "taktik-v1", name: "Taktik v1", color: "#818cf8",
  blurb: "First version: a flat mid bid, cost plus half the headroom.",
  bid(state) {
    const headroom = state.order.ceiling - state.cost;
    if (headroom < 2) return null;
    return clampBid(state.cost + Math.max(1, Math.floor(headroom / 2)), state);
  },
};

export const taktikV2Bot = {
  id: "taktik-v2", name: "Taktik v2", color: "#f472b6",
  blurb: "Adapts to capacity and orders left: cheap when capacity is plentiful, picky when it is scarce.",
  bid(state) {
    const { order, cost, capacityLeft, ordersLeft } = state;
    const headroom = order.ceiling - cost;
    if (headroom < 2 || capacityLeft < order.size) return null;
    const pressure = capacityLeft / Math.max(1, ordersLeft + 1); // capacity per order left
    if (pressure < 0.7 && headroom < 6) return null; // save scarce capacity
    const share = pressure > 1.6 ? 0.18 : pressure > 1 ? 0.32 : 0.5;
    const sizeBonus = order.size <= 2 ? 0 : 1;
    return clampBid(cost + Math.max(1, Math.round(headroom * share)) + sizeBonus, state);
  },
};

export const zufallFixBot = {
  id: "zufall-fix", name: "Zufall-fix", color: "#a3e635",
  blurb: "Seeded pseudo-random bids: same seed, same bids, every replay.",
  bid(state) {
    const headroom = state.order.ceiling - state.cost;
    if (headroom < 1) return null;
    if (state.random() < 0.12) return null;
    return clampBid(state.cost + 1 + Math.floor(state.random() * headroom), state);
  },
};

export const depotBot = {
  id: "depot", name: "Depot", color: "#f87171",
  blurb: "Hoards capacity for small, rich orders; ignores bulky low-margin work.",
  bid(state) {
    const { order, cost } = state;
    const marginPerUnit = (order.ceiling - cost) / order.size;
    if (order.size > 3 && marginPerUnit < 2) return null;
    if (marginPerUnit < 1.2) return null;
    return clampBid(cost + Math.max(1, Math.floor((order.ceiling - cost) * 0.35)), state);
  },
};

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, depotBot];

export function botById(id) {
  return REFERENCE_BOTS.find((b) => b.id === id) || REFERENCE_BOTS[0];
}

// A parameterised bot a developer can register from the Developer page
// without editing code: margin share of the headroom, minimum headroom.
export function makeCustomBot({ name, marginShare, minHeadroom }) {
  return {
    id: "custom-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name, color: "#e2e8f0",
    blurb: `Custom bot: bids cost + ${Math.round(marginShare * 100)}% of headroom, needs headroom ${minHeadroom}+.`,
    bid(state) {
      const headroom = state.order.ceiling - state.cost;
      if (headroom < minHeadroom) return null;
      return clampBid(state.cost + Math.max(1, Math.round(headroom * marginShare)), state);
    },
  };
}
