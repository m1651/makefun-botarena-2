// BotArena engine: seeded orders, deterministic bots, replayable duel logs.
// Bot interface: a bot is a function (visibleState) => integerBid | null (pass).
// visibleState = { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,
//                  cost, capacityLeft, myScore }  // only what the rules show a bot
export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY = "Seat 1 wins equal bids";

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function nextRandom() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function generateOrders(seed) {
  const rand = mulberry32(hashSeed("orders:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);            // 1..5 capacity units
    const ceiling = 8 + Math.floor(rand() * 21);        // 8..28 points
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}
function clampBid(state, bid) {
  if (bid === null || bid === undefined) return null;
  if (state.capacityLeft < state.size) return null;
  const b = Math.round(bid);
  if (b <= state.cost || b > state.ceiling) return null;
  return b;
}
// --- Built-in deterministic bots (add yours in this shape) ---
export function sprintBot(state) {           // bids low, wins volume, burns capacity
  return clampBid(state, state.cost + 2);
}
export function margeBot(state) {            // bids for a fat margin, often loses
  const margin = Math.max(5, Math.round(state.size * 2.6));
  if (state.ceiling - state.cost < margin) return null; // picky: fat margin or pass
  return clampBid(state, state.cost + margin);
}
export function taktikV1Bot(state) {         // margin scales with size and scarcity
  const room = state.capacityLeft / Math.max(1, state.ordersLeft);
  if (room < 0.45 && state.size >= 4 && state.ceiling - state.cost < 6) return null;
  const margin = Math.round(state.size * 1.8) + (room < 0.6 ? 2 : 0);
  return clampBid(state, Math.min(state.ceiling, state.cost + margin));
}
export function taktikV2Bot(state) {         // v2: ration capacity, spend it late
  const room = state.capacityLeft / Math.max(1, state.ordersLeft);
  const richness = state.ceiling - state.cost;
  if (richness < 2) return null;
  // Endgame: capacity left near the end is worthless unspent, so bid to win.
  if (state.capacityLeft > state.ordersLeft * 2) return clampBid(state, state.cost + 2);
  if (room < 0.5 && richness < 8) return null;                  // save room for rich orders
  // Price per unit rises as capacity gets scarcer; rich ceilings can pay it.
  const perUnit = room > 1.0 ? 1.4 : room > 0.7 ? 2.0 : 2.7;
  const margin = Math.max(3, Math.round(state.size * perUnit));
  return clampBid(state, Math.min(state.ceiling, state.cost + margin));
}
export function zufallFixBot(state) {        // seeded pseudo-random, replayable
  const r = mulberry32(hashSeed(state.seed + ":zufall:" + state.leg + ":" + state.orderIndex))();
  if (r < 0.12) return null;
  const span = state.ceiling - state.cost;
  if (span < 1) return null;
  return clampBid(state, state.cost + 1 + Math.floor(r * span));
}
export const BOTS = [
  { id: "sprint", name: "Sprint", blurb: "cost+2, wins volume", bid: sprintBot },
  { id: "marge", name: "Marge", blurb: "bids for margin", bid: margeBot },
  { id: "taktik-v1", name: "Taktik v1", blurb: "capacity-aware", bid: taktikV1Bot },
  { id: "taktik-v2", name: "Taktik v2", blurb: "reserves for rich orders", bid: taktikV2Bot },
  { id: "zufall-fix", name: "Zufall-fix", blurb: "seeded pseudo-random", bid: zufallFixBot },
];
export function botById(id) { return BOTS.find((b) => b.id === id) || BOTS[0]; }

export function validateBid(rawBid, order, capacityLeft) {
  if (rawBid === null || rawBid === undefined) return { valid: false, bid: null, why: "passed" };
  if (!Number.isInteger(rawBid)) return { valid: false, bid: rawBid, why: "bid is not a whole number" };
  if (capacityLeft < order.size) return { valid: false, bid: rawBid, why: "not enough capacity left" };
  if (rawBid <= order.cost) return { valid: false, bid: rawBid, why: "bid must be above cost " + order.cost };
  if (rawBid > order.ceiling) return { valid: false, bid: rawBid, why: "bid above ceiling " + order.ceiling };
  return { valid: true, bid: rawBid, why: "valid" };
}

export function playLeg(seed, orders, seatBots, leg) {
  // seatBots[0] sits in Seat 1 (tie priority), seatBots[1] in Seat 2.
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const state = {
        seed, leg, seat: seat + 1, orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size, ceiling: order.ceiling, cost: order.cost,
        capacityLeft: capacity[seat], myScore: score[seat],
      };
      let raw = null;
      try { raw = bot.bid(state); } catch (e) { raw = null; }
      return validateBid(raw, order, capacity[seat]);
    });
    let winnerSeat = null, reason;
    const [b0, b1] = bids;
    if (b0.valid && b1.valid) {
      if (b0.bid < b1.bid) { winnerSeat = 0; reason = "lowest valid bid wins"; }
      else if (b1.bid < b0.bid) { winnerSeat = 1; reason = "lowest valid bid wins"; }
      else { winnerSeat = 0; reason = "equal bids: " + TIE_PRIORITY.toLowerCase(); }
    } else if (b0.valid) { winnerSeat = 0; reason = "only valid bid"; }
    else if (b1.valid) { winnerSeat = 1; reason = "only valid bid"; }
    else reason = "no valid bid: order goes to nobody";
    let earned = 0;
    if (winnerSeat !== null) {
      earned = bids[winnerSeat].bid - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += earned;
    }
    rows.push({
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids: bids.map((b) => b.bid), bidWhy: bids.map((b) => b.why),
      winnerSeat, winnerBot: winnerSeat === null ? null : seatBots[winnerSeat].id,
      earned, reason,
      capacityAfter: capacity.slice(), scoreAfter: score.slice(),
    });
  }
  return { rows, score, capacity };
}

export function runDuel(seed, botAId, botBId) {
  const orders = generateOrders(seed);
  const a = botById(botAId), b = botById(botBId);
  const leg1 = playLeg(seed, orders, [a, b], 1);   // A in Seat 1
  const leg2 = playLeg(seed, orders, [b, a], 2);   // seats swapped, fresh 24 each
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    format: "botarena-duel/1", seed: String(seed), botA: a.id, botB: b.id,
    tiePriority: TIE_PRIORITY, orders, legs: [leg1.rows, leg2.rows],
    legScores: [leg1.score, leg2.score], totalA, totalB,
    winner: totalA > totalB ? a.id : totalB > totalA ? b.id : "draw",
  };
  log.hash = duelLogHash(log);
  return log;
}
export function duelLogHash(log) {
  const core = JSON.stringify([log.seed, log.botA, log.botB, log.legs, log.totalA, log.totalB]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < core.length; i++) {
    const ch = core.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}
export function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== "botarena-duel/1" || !Array.isArray(log.legs)) {
    throw new Error("Not a botarena-duel/1 log");
  }
  const replayed = runDuel(log.seed, log.botA, log.botB);
  if (replayed.hash !== duelLogHash(log)) throw new Error("Log hash does not match its seed and bots");
  return replayed;
}
export function runLeaderboard(baseSeed) {
  const table = new Map(BOTS.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0,
  }]));
  let pairNo = 0;
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    // Each pair meets in both seat orders (two duels; each duel itself swaps seats per leg).
    for (const [x, y] of [[BOTS[i], BOTS[j]], [BOTS[j], BOTS[i]]]) {
      const duel = runDuel(String(baseSeed) + "-rr" + pairNo, x.id, y.id);
      const tx = table.get(x.id), ty = table.get(y.id);
      tx.played++; ty.played++;
      tx.scoreSum += duel.totalA; ty.scoreSum += duel.totalB;
      if (duel.winner === "draw") { tx.draws++; ty.draws++; tx.points += 1; ty.points += 1; }
      else if (duel.winner === x.id) { tx.wins++; ty.losses++; tx.points += 3; }
      else { ty.wins++; tx.losses++; ty.points += 3; }
    }
    pairNo++;
  }
  return [...table.values()]
    .map((r) => ({ ...r, avgScore: r.played ? r.scoreSum / r.played : 0 }))
    .sort((p, q) => q.points - p.points || q.avgScore - p.avgScore || p.name.localeCompare(q.name));
}
export function compareBotVersions(versionXId, versionYId, opponentIds, seeds) {
  const rows = [], changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0;
  for (const oppId of opponentIds) for (const seed of seeds) {
    const dx = runDuel(seed, versionXId, oppId);
    const dy = runDuel(seed, versionYId, oppId);
    totalX += dx.totalA; totalY += dy.totalA;
    if (dx.winner === versionXId) winsX++;
    if (dy.winner === versionYId) winsY++;
    rows.push({ opponent: oppId, seed: String(seed), scoreX: dx.totalA, scoreY: dy.totalA,
      oppVsX: dx.totalB, oppVsY: dy.totalB, diff: dy.totalA - dx.totalA });
    for (let leg = 0; leg < 2; leg++) for (let i = 0; i < ORDERS_PER_DUEL; i++) {
      const rx = dx.legs[leg][i], ry = dy.legs[leg][i];
      // The version bot sits in Seat 1 in leg 1 and Seat 2 in leg 2.
      const seat = leg === 0 ? 0 : 1;
      if (rx.bids[seat] !== ry.bids[seat] || rx.winnerBot !== ry.winnerBot) {
        changedOrders.push({ opponent: oppId, seed: String(seed), leg: leg + 1, index: i,
          size: rx.size, ceiling: rx.ceiling, bidX: rx.bids[seat], bidY: ry.bids[seat],
          winnerX: rx.winnerBot, winnerY: ry.winnerBot });
      }
    }
  }
  return { rows, changedOrders, totalX, totalY, diff: totalY - totalX, winsX, winsY };
}
