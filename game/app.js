// BotArena screens: arena, replay, leaderboard, version comparison, developer page.
// Every screen is rendered from engine.js results — no hard-coded outcomes.
import { BOTS, botById, runDuel, runLeaderboard, compareBotVersions,
  exportDuelLogJson, importDuelLogJson, TIE_PRIORITY } from "./engine.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("screen") || "arena",
  seed: params.get("seed") || "arena-42",
  botA: params.get("a") || "taktik-v1",
  botB: params.get("b") || "taktik-v2",
  step: Math.min(60, Math.max(0, parseInt(params.get("step") || "14", 10) || 0)),
  playing: false, timer: null,
  versionX: params.get("x") || "taktik-v1",
  versionY: params.get("y") || "taktik-v2",
  notice: "",
};
let duel = runDuel(state.seed, state.botA, state.botB);
const app = document.getElementById("app");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botOptions = (sel) => BOTS.map((b) =>
  `<option value="${b.id}"${b.id === sel ? " selected" : ""}>${b.name} — ${b.blurb}</option>`).join("");
function flatRows(log) { return [...log.legs[0], ...log.legs[1]]; }
function totalsUpTo(log, step) {
  let a = 0, b = 0;
  flatRows(log).slice(0, step).forEach((r) => {
    if (r.winnerBot === log.botA) a += r.earned;
    else if (r.winnerBot === log.botB) b += r.earned;
  });
  return [a, b];
}
function seedHashBanner(log) {
  return `<div class="seedhash"><small>SEED</small> ${esc(log.seed)} &nbsp;<small>LOG HASH</small> ${log.hash}</div>`;
}
function duelControls(prefix) {
  return `<div class="controls">
    <label>Bot A<select id="${prefix}-a">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="${prefix}-b">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="${prefix}-seed" value="${esc(state.seed)}" size="12"></label>
    <button class="act" id="${prefix}-load">Load duel</button>
    <button class="ghost" id="${prefix}-back">◀ Step back</button>
    <button class="ghost" id="${prefix}-fwd">Step forward ▶</button>
    <button class="ghost" id="${prefix}-play">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
    <span class="muted">order ${state.step} / 60 (30 orders × 2 legs, seats swapped)</span></div>`;
}
function bindDuelControls(prefix) {
  const $ = (id) => document.getElementById(prefix + "-" + id);
  $("load").onclick = () => {
    state.botA = $("a").value; state.botB = $("b").value; state.seed = $("seed").value || "arena-42";
    duel = runDuel(state.seed, state.botA, state.botB); state.step = 0; stopPlay(); render();
  };
  $("back").onclick = () => { state.step = Math.max(0, state.step - 1); render(); };
  $("fwd").onclick = () => { state.step = Math.min(60, state.step + 1); render(); };
  $("play").onclick = () => state.playing ? (stopPlay(), render()) : startPlay();
}
function startPlay() {
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.step >= 60) { stopPlay(); } else state.step++;
    render();
  }, 650);
  render();
}
function stopPlay() { state.playing = false; if (state.timer) clearInterval(state.timer); state.timer = null; }

function botCard(log, side, row, totals) {
  const botId = side === "a" ? log.botA : log.botB;
  const bot = botById(botId);
  const seatIdx = row ? (row.leg === 1 ? (side === "a" ? 0 : 1) : (side === "a" ? 1 : 0)) : (side === "a" ? 0 : 1);
  const bid = row ? row.bids[seatIdx] : null;
  const cap = row ? row.capacityAfter[seatIdx] : 24;
  const won = row && row.winnerBot === botId;
  return `<div class="botcard ${side}${won ? " winner" : ""}">
    <div class="seat">Bot ${side.toUpperCase()} · Seat ${seatIdx + 1}${seatIdx === 0 ? " (tie priority)" : ""}</div>
    <div class="botname">${bot.name} ${won ? "🏆 wins order" : ""}</div>
    <div class="muted small">${bot.blurb}</div>
    <div>hidden bid: <span class="bid">${row ? (bid === null ? "PASS" : bid) : "—"}</span>
      <span class="muted small">${row ? esc(row.bidWhy[seatIdx]) : ""}</span></div>
    <div class="small muted">capacity left ${cap} / 24</div>
    <div class="bar"><i style="width:${(cap / 24) * 100}%"></i></div>
    <div>running score <span class="big">${side === "a" ? totals[0] : totals[1]}</span> pts</div></div>`;
}
function orderStrip(log, step) {
  return `<div class="orderstrip">${flatRows(log).map((r, i) => {
    const cls = i === step - 1 ? "cur" : i < step ? (r.winnerBot === log.botA ? "wa" : r.winnerBot === log.botB ? "wb" : "none") : "";
    return `<span class="${cls}" title="leg ${r.leg} order ${r.index + 1}">${r.index + 1}</span>`;
  }).join("")}</div><div class="small muted">leg 1 (A in Seat 1) then leg 2 (seats swapped, fresh 24 capacity each) · blue = A won · red = B won · grey = nobody</div>`;
}
function renderDuelScreen(kind) {
  const rows = flatRows(duel);
  const row = state.step > 0 ? rows[state.step - 1] : null;
  const totals = totalsUpTo(duel, state.step);
  const done = state.step >= 60;
  const verdict = done
    ? (duel.winner === "draw" ? `Draw ${duel.totalA}–${duel.totalB}`
      : `${botById(duel.winner).name} wins the duel ${duel.totalA}–${duel.totalB}`)
    : `live: ${botById(duel.botA).name} ${totals[0]} — ${totals[1]} ${botById(duel.botB).name}`;
  app.innerHTML = `
  <section class="panel"><h2>${kind === "arena" ? "Arena — live duel" : "Replay — step through a finished duel"}</h2>
    ${duelControls(kind)}${seedHashBanner(duel)}
    <div class="why">${row
      ? `Leg ${row.leg}, order ${row.index + 1}/30: size ${row.size} units · ceiling ${row.ceiling} · cost ${row.cost} → ${row.winnerBot ? botById(row.winnerBot).name + " earns +" + row.earned : "nobody"} (${esc(row.reason)})`
      : "Press Step forward or Play: both bots bid hidden, lowest valid bid wins."}</div>
    <div class="muted">${verdict} · ${TIE_PRIORITY}</div>
    ${kind === "replay" ? `<input type="range" min="0" max="60" value="${state.step}" id="replay-range">
      <div class="small muted">Why this order was won/lost: ${row ? esc(row.reason) +
        `; bids were ${row.bids.map((x) => x === null ? "pass" : x).join(" vs ")} (Seat 1 vs Seat 2), ` +
        `capacity after: ${row.capacityAfter.join(" / ")}, leg score after: ${row.scoreAfter.join(" / ")}.` : "step to an order."}</div>` : ""}
  </section>
  <section class="grid2">${botCard(duel, "a", row, totals)}${botCard(duel, "b", row, totals)}</section>
  <section class="panel">${orderStrip(duel, state.step)}</section>`;
  bindDuelControls(kind);
  if (kind === "replay") document.getElementById("replay-range").oninput = (e) => { state.step = +e.target.value; render(); };
}
function renderLeaderboard() {
  const rows = runLeaderboard(state.seed);
  app.innerHTML = `<section class="panel"><h2>Leaderboard — round-robin, every pair in both seat orders</h2>
    <div class="controls"><label>Base seed<input id="lb-seed" value="${esc(state.seed)}"></label>
    <button class="act" id="lb-run">Run round-robin</button>
    <span class="muted">${BOTS.length} bots · 3 pts per win, 1 per draw · each duel = 30 orders × 2 swapped legs</span></div>
    <table><tr><th># Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Average score</th></tr>
    ${rows.map((r, i) => `<tr class="${i === 0 ? "hl" : ""}"><td>${i + 1}. ${r.name}</td><td>${r.played}</td><td>${r.wins}</td>
      <td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td></tr>`).join("")}
    </table><p class="muted small">Deterministic: same base seed always rebuilds this exact table.</p></section>
  <section class="panel"><h2>Built-in bots</h2><div class="grid2">
    ${BOTS.map((b) => `<div class="botcard"><div class="botname">${b.name}</div>
      <div class="muted">${b.blurb} · deterministic, seeded where random</div></div>`).join("")}
    <div class="botcard"><div class="botname">Your bot</div>
      <div class="muted">a function <code>(visibleState) =&gt; bid | null</code> — Developer tab shows how to add it,
      plus JSON export / import of a full duel log.</div></div>
  </div></section>`;
  document.getElementById("lb-run").onclick = () => { state.seed = document.getElementById("lb-seed").value || state.seed; render(); };
}
function renderCompare() {
  const opponents = ["sprint", "marge", "zufall-fix"];
  const seeds = [state.seed, state.seed + "-2", state.seed + "-3"];
  const cmp = compareBotVersions(state.versionX, state.versionY, opponents, seeds);
  const name = (id) => id ? botById(id).name : "nobody";
  app.innerHTML = `<section class="panel"><h2>Version comparison — same opponents, same seeds</h2>
    <div class="controls"><label>Version X<select id="cmp-x">${botOptions(state.versionX)}</select></label>
    <label>Version Y<select id="cmp-y">${botOptions(state.versionY)}</select></label>
    <label>Seed<input id="cmp-seed" value="${esc(state.seed)}"></label>
    <button class="act" id="cmp-run">Compare versions</button></div>
    <div class="kpis"><div><b>${cmp.totalX}</b>${name(state.versionX)} total (${cmp.winsX} duel wins)</div>
    <div><b>${cmp.totalY}</b>${name(state.versionY)} total (${cmp.winsY} duel wins)</div>
    <div><b class="${cmp.diff >= 0 ? "pos" : "neg"}">${cmp.diff >= 0 ? "+" : ""}${cmp.diff}</b>difference Y − X</div>
    <div><b>${cmp.changedOrders.length}</b>orders changed</div></div>
    <table><tr><th>Opponent</th><th>Seed</th><th>X score</th><th>Y score</th><th>Diff</th></tr>
    ${cmp.rows.map((r) => `<tr><td>${name(r.opponent)}</td><td>${esc(r.seed)}</td><td>${r.scoreX}</td><td>${r.scoreY}</td>
      <td class="${r.diff >= 0 ? "pos" : "neg"}">${r.diff >= 0 ? "+" : ""}${r.diff}</td></tr>`).join("")}</table></section>
  <section class="panel"><h2>Orders where the result changed (first 12 of ${cmp.changedOrders.length})</h2>
    <table><tr><th>Opponent</th><th>Seed</th><th>Leg·Order</th><th>Size/Ceiling</th><th>Bid X→Y</th><th>Winner X→Y</th></tr>
    ${cmp.changedOrders.slice(0, 12).map((c) => `<tr><td>${name(c.opponent)}</td><td>${esc(c.seed)}</td>
      <td>${c.leg}·${c.index + 1}</td><td>${c.size} / ${c.ceiling}</td>
      <td>${c.bidX === null ? "pass" : c.bidX} → ${c.bidY === null ? "pass" : c.bidY}</td>
      <td>${name(c.winnerX)} → ${name(c.winnerY)}</td></tr>`).join("")}</table>
    <p class="small muted">Developer: a bot is <code>(visibleState) =&gt; integerBid | null</code> — see Developer tab for the
    interface plus JSON export / import of a full duel log.</p></section>`;
  document.getElementById("cmp-run").onclick = () => {
    state.versionX = document.getElementById("cmp-x").value;
    state.versionY = document.getElementById("cmp-y").value;
    state.seed = document.getElementById("cmp-seed").value || state.seed; render();
  };
}
function renderDeveloper() {
  app.innerHTML = `<section class="panel"><h2>Developer — bot interface</h2>
  <p>A bot is a JavaScript function. It receives only the visible state and returns a whole-number bid or <code>null</code> to pass.
  Add one to <code>BOTS</code> in <code>game/engine.js</code> and it appears on every screen.</p>
  <pre>// visibleState = { seed, leg, seat, orderIndex, ordersLeft,
//                  size, ceiling, cost, capacityLeft, myScore }
export function myBot(state) {
  if (state.capacityLeft &lt; state.size) return null; // pass
  const bid = state.cost + 2;                        // above cost…
  return bid &lt;= state.ceiling ? bid : null;          // …at most the ceiling
}
// register: { id: "my-bot", name: "MyBot", blurb: "…", bid: myBot }</pre>
  ${seedHashBanner(duel)}
  <h2>Export / import a full duel log (JSON)</h2>
  <textarea id="dev-json">${esc(exportDuelLogJson(duel))}</textarea>
  <div class="controls" style="margin-top:8px">
    <button class="act" id="dev-export">Export current duel</button>
    <button class="ghost" id="dev-download">Download JSON</button>
    <button class="ghost" id="dev-import">Import &amp; replay</button>
    <span class="muted">${esc(state.notice)}</span></div></section>`;
  const box = document.getElementById("dev-json");
  document.getElementById("dev-export").onclick = () => { box.value = exportDuelLogJson(duel); };
  document.getElementById("dev-download").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([box.value], { type: "application/json" }));
    a.download = "botarena-duel-" + duel.seed + ".json"; a.click(); URL.revokeObjectURL(a.href);
  };
  document.getElementById("dev-import").onclick = () => {
    try {
      duel = importDuelLogJson(box.value);
      state.seed = duel.seed; state.botA = duel.botA; state.botB = duel.botB; state.step = 60;
      state.notice = "Imported and hash-verified: " + duel.hash; state.screen = "replay";
    } catch (e) { state.notice = "Import failed: " + e.message; }
    render();
  };
}
function render() {
  document.querySelectorAll("#tabs button").forEach((b) =>
    b.classList.toggle("on", b.dataset.screen === state.screen));
  if (state.screen === "leaderboard") renderLeaderboard();
  else if (state.screen === "compare") renderCompare();
  else if (state.screen === "developer") renderDeveloper();
  else renderDuelScreen(state.screen === "replay" ? "replay" : "arena");
}
document.querySelectorAll("#tabs button").forEach((b) =>
  b.onclick = () => { state.screen = b.dataset.screen; stopPlay(); render(); });
render();
