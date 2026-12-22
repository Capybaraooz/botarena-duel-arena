// BotArena app: arena, replay, leaderboard, version comparison, developer.
// Every screen is driven by runDuel() from duel-engine.js — no canned data.
import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from "./duel-engine.js";
import { REFERENCE_BOTS, botById, makeCustomBot } from "./reference-bots.js";

const $ = (id) => document.getElementById(id);
const allBots = [...REFERENCE_BOTS];
const findBot = (id) => allBots.find((b) => b.id === id) || botById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function fillPickers() {
  for (const id of ["arena-bot-a", "arena-bot-b", "replay-bot-a", "replay-bot-b", "compare-x", "compare-y"]) {
    const sel = $(id), keep = sel.value;
    sel.innerHTML = allBots.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("");
    if (keep) sel.value = keep;
  }
}

// Flatten a duel log into 60 steps. In leg 2 the seats swap, so bot A is
// Seat 2 there; each step reports A/B bids, capacity and score directly.
function duelSteps(log) {
  const steps = [];
  // Scores are duel totals: leg 2 adds onto the leg 1 result, while
  // capacity restarts at 24 for each leg.
  let baseA = 0, baseB = 0;
  for (const leg of log.legs) {
    for (const e of leg.entries) {
      const aIsSeat1 = leg.leg === 1;
      steps.push({
        leg: leg.leg, order: e.order, why: e.why,
        bidA: aIsSeat1 ? e.bidSeat1 : e.bidSeat2,
        bidB: aIsSeat1 ? e.bidSeat2 : e.bidSeat1,
        winner: e.winnerSeat === null ? null : (e.winnerSeat === 1) === aIsSeat1 ? "A" : "B",
        capA: aIsSeat1 ? e.capacitySeat1 : e.capacitySeat2,
        capB: aIsSeat1 ? e.capacitySeat2 : e.capacitySeat1,
        scoreA: baseA + (aIsSeat1 ? e.scoreSeat1 : e.scoreSeat2),
        scoreB: baseB + (aIsSeat1 ? e.scoreSeat2 : e.scoreSeat1),
      });
    }
    baseA = steps[steps.length - 1].scoreA;
    baseB = steps[steps.length - 1].scoreB;
  }
  return steps;
}

function botPanel(bot, seatLabel, bid, capacity, score, isWinner, revealed) {
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="bot-panel ${isWinner ? "winner" : ""}">
    <div class="bot-seat">${seatLabel}</div>
    <div class="bot-name" style="color:${bot.color}">${esc(bot.name)}</div>
    <div class="bid-label">sealed bid</div>
    <div class="bid-big">${revealed ? (bid === null ? "pass" : bid) : "•••"}</div>
    <div class="cap-bar"><div class="cap-fill" style="width:${pct}%;background:${bot.color}"></div></div>
    <div class="muted">capacity left ${capacity} / ${START_CAPACITY}</div>
    <div class="score-row"><div><b>${score}</b><span class="muted">duel score</span></div>
    <div><b>${isWinner ? "★ wins order" : "—"}</b><span class="muted">this order</span></div></div>
  </div>`;
}

function stageHtml(log, stepIndex) {
  const steps = duelSteps(log);
  const botA = findBot(log.botAId), botB = findBot(log.botBId);
  if (stepIndex <= 0) {
    return `<p class="leg-banner">Leg 1 — ${esc(botA.name)} is Seat 1 (tie priority), ${esc(botB.name)} is Seat 2</p>
    <div class="stage">${botPanel(botA, "Seat 1 · Bot A", null, START_CAPACITY, 0, false, false)}
    <div class="order-card"><div class="ord">Ready</div><div class="size">30 orders</div>
    <div class="muted">Press Play or Step. Bids stay sealed until each order is revealed.</div>
    <div class="verdict">Seed ${esc(log.seed)} · hash ${log.hash}</div></div>
    ${botPanel(botB, "Seat 2 · Bot B", null, START_CAPACITY, 0, false, false)}</div>`;
  }
  const s = steps[Math.min(stepIndex, 60) - 1];
  const seatOfA = s.leg === 1 ? "Seat 1" : "Seat 2";
  const seatOfB = s.leg === 1 ? "Seat 2" : "Seat 1";
  const done = stepIndex >= 60;
  const verdict = done
    ? (log.winner === "draw" ? `Draw ${log.scoreA}–${log.scoreB}` :
      `${log.winner === "A" ? log.botAName : log.botBName} wins the duel ${log.scoreA}–${log.scoreB}`)
    : s.winner === null ? "Nobody wins this order"
    : `${s.winner === "A" ? log.botAName : log.botBName} wins this order`;
  return `<p class="leg-banner">Leg ${s.leg} of 2 — seats ${s.leg === 1 ? "as picked" : "swapped"} · order ${s.order.index} of 30 · step ${stepIndex} of 60</p>
  <div class="stage">
    ${botPanel(botA, `${seatOfA} · Bot A`, s.bidA, s.capA, s.scoreA, s.winner === "A", true)}
    <div class="order-card"><div class="ord">Order ${s.order.index} · leg ${s.leg}</div>
      <div class="boxes">${"▦".repeat(s.order.size)}</div>
      <div class="size">${s.order.size} units</div>
      <div>Price ceiling <b>${s.order.ceiling}</b> · cost <b>${s.order.cost}</b> (3/unit)</div>
      <div class="muted">Valid bids: ${s.order.cost + 1}–${s.order.ceiling}, capacity permitting. Lowest wins, ties to Seat 1.</div>
      <div class="verdict">${esc(verdict)}</div>
      <div class="muted">Seed ${esc(log.seed)} · log hash ${log.hash}</div>
    </div>
    ${botPanel(botB, `${seatOfB} · Bot B`, s.bidB, s.capB, s.scoreB, s.winner === "B", true)}
  </div>`;
}

function logTableHtml(log, uptoStep) {
  const steps = duelSteps(log);
  const rows = steps.map((s, i) => {
    const cls = i + 1 === uptoStep ? "current" : i + 1 > uptoStep ? "future" : "";
    const win = s.winner === null ? "nobody" : s.winner === "A" ? log.botAName : log.botBName;
    return `<tr class="${cls}"><td>Leg ${s.leg} · #${s.order.index}</td><td>${s.order.size}</td>
      <td>${s.order.ceiling}</td><td>${s.order.cost}</td>
      <td>${s.bidA ?? "pass"}</td><td>${s.bidB ?? "pass"}</td><td>${esc(win)}</td>
      <td>${s.capA} / ${s.capB}</td><td>${s.scoreA}–${s.scoreB}</td></tr>`;
  }).join("");
  return `<tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>${esc(log.botAName)} bid</th><th>${esc(log.botBName)} bid</th><th>Winner</th>
    <th>Capacity A/B</th><th>Score A–B</th></tr>${rows}`;
}

// ---- Arena state ----
let arenaLog = null, arenaStep = 0, arenaTimer = null;
function renderArena() {
  $("arena-stage").innerHTML = stageHtml(arenaLog, arenaStep);
  $("arena-log").innerHTML = logTableHtml(arenaLog, arenaStep);
  $("arena-seed-hash").textContent = `seed ${arenaLog.seed} · hash ${arenaLog.hash}`;
  $("arena-progress").textContent = `— step ${arenaStep} of 60 · final ${arenaLog.scoreA}–${arenaLog.scoreB}`;
}
function newArenaDuel(step = 0) {
  stopPlay();
  arenaLog = runDuel($("arena-seed").value.trim() || "arena-42",
    findBot($("arena-bot-a").value), findBot($("arena-bot-b").value));
  arenaStep = step;
  renderArena();
}
function stopPlay() {
  if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; $("arena-play").textContent = "▶ Play"; }
}

// ---- Replay state ----
let replayLog = null, replayStep = 0;
function renderReplay() {
  $("replay-stage").innerHTML = stageHtml(replayLog, replayStep);
  $("replay-seed-big").textContent = replayLog.seed;
  $("replay-hash-big").textContent = replayLog.hash;
  $("replay-slider").value = replayStep;
  $("replay-why").textContent = replayStep === 0
    ? "Step forward to reveal the first order. Every explanation is generated from the bids, the ceiling and the seat priority."
    : duelSteps(replayLog)[replayStep - 1].why;
}
function openReplay(log, step = 0) {
  replayLog = log; replayStep = step; renderReplay();
}

// ---- Leaderboard: round-robin, each pair in both seat orders ----
export function runLeague(bots = REFERENCE_BOTS, seedBase = "league") {
  const table = new Map(bots.map((b) => [b.id,
    { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0 }]));
  let duels = 0;
  for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) {
    for (const [a, b] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
      for (let s = 1; s <= 3; s++) {
        const log = runDuel(`${seedBase}-${s}`, a, b); duels++;
        const ra = table.get(a.id), rb = table.get(b.id);
        ra.played++; rb.played++; ra.scoreFor += log.scoreA; rb.scoreFor += log.scoreB;
        if (log.winner === "A") { ra.wins++; rb.losses++; ra.points += 3; }
        else if (log.winner === "B") { rb.wins++; ra.losses++; rb.points += 3; }
        else { ra.draws++; rb.draws++; ra.points++; rb.points++; }
      }
    }
  }
  const rows = [...table.values()].sort((x, y) =>
    y.points - x.points || y.scoreFor / y.played - x.scoreFor / x.played);
  return { rows, duels };
}
function renderLeague() {
  const { rows, duels } = runLeague();
  $("league-table").innerHTML = `<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League points</th><th>Average score</th></tr>` + rows.map((r, i) =>
    `<tr><td>${i + 1}</td><td style="text-align:left"><b style="color:${r.bot.color}">${esc(r.bot.name)}</b></td>
     <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
     <td><b>${r.points}</b></td><td>${(r.scoreFor / r.played).toFixed(1)}</td></tr>`).join("");
  $("league-note").textContent = `${duels} duels (each pair, both seat orders, seeds league-1…league-3). Re-running gives the identical table — the engine has no hidden randomness.`;
  $("bot-cards").innerHTML = REFERENCE_BOTS.map((b) =>
    `<div class="bot-card" style="border-top-color:${b.color}"><b style="color:${b.color}">${esc(b.name)}</b><p>${esc(b.blurb)}</p></div>`).join("");
}

// ---- Version comparison: X and Y vs the same 3 opponents, same seeds ----
export function compareVersions(botX, botY, seedBase) {
  const opponents = REFERENCE_BOTS.filter((b) => b.id !== botX.id && b.id !== botY.id).slice(0, 3);
  const rows = [], changed = [];
  let totalX = 0, totalY = 0;
  for (const opp of opponents) {
    for (const seed of [`${seedBase}-a`, `${seedBase}-b`]) {
      const logX = runDuel(seed, botX, opp);
      const logY = runDuel(seed, botY, opp);
      totalX += logX.scoreA; totalY += logY.scoreA;
      rows.push({ opponent: opp.name, seed, scoreX: logX.scoreA, oppVsX: logX.scoreB,
        scoreY: logY.scoreA, oppVsY: logY.scoreB });
      const stepsX = duelSteps(logX), stepsY = duelSteps(logY);
      stepsX.forEach((sx, i) => {
        const sy = stepsY[i];
        if (sx.winner !== sy.winner) {
          changed.push({ opponent: opp.name, seed, leg: sx.leg, order: sx.order,
            bidX: sx.bidA, bidY: sy.bidA, winnerX: sx.winner, winnerY: sy.winner });
        }
      });
    }
  }
  return { opponents, rows, changed, totalX, totalY };
}
function renderCompare() {
  const botX = findBot($("compare-x").value), botY = findBot($("compare-y").value);
  const { rows, changed, totalX, totalY } = compareVersions(botX, botY, $("compare-seed").value.trim() || "compare-7");
  const delta = totalY - totalX;
  const name = (w, self, opp) => w === null ? "nobody" : w === "A" ? self : opp;
  $("compare-result").innerHTML = `<div class="card">
    <h2>${esc(botX.name)} vs ${esc(botY.name)} — identical opponents and seeds</h2>
    <p>Total score: <b style="color:${botX.color}">${esc(botX.name)} ${totalX}</b> ·
       <b style="color:${botY.color}">${esc(botY.name)} ${totalY}</b> ·
       difference <span class="${delta >= 0 ? "delta-pos" : "delta-neg"}">${delta >= 0 ? "+" : ""}${delta} for ${esc(botY.name)}</span>
       over ${rows.length} duels.</p>
    <table class="log"><tr><th>Opponent</th><th>Seed</th><th>${esc(botX.name)}</th><th>Opponent</th>
      <th>${esc(botY.name)}</th><th>Opponent</th><th>Δ</th></tr>
    ${rows.map((r) => `<tr><td>${esc(r.opponent)}</td><td>${esc(r.seed)}</td><td>${r.scoreX}</td>
      <td>${r.oppVsX}</td><td>${r.scoreY}</td><td>${r.oppVsY}</td>
      <td class="${r.scoreY - r.scoreX >= 0 ? "delta-pos" : "delta-neg"}">${r.scoreY - r.scoreX >= 0 ? "+" : ""}${r.scoreY - r.scoreX}</td></tr>`).join("")}
    </table>
    <h2>Orders where the result changed (${changed.length})</h2>
    <div class="log-wrap"><table class="log"><tr><th>Vs</th><th>Seed</th><th>Leg · order</th><th>Size</th>
      <th>Ceiling</th><th>${esc(botX.name)} bid → winner</th><th>${esc(botY.name)} bid → winner</th></tr>
    ${changed.slice(0, 40).map((c) => `<tr><td>${esc(c.opponent)}</td><td>${esc(c.seed)}</td>
      <td>Leg ${c.leg} · #${c.order.index}</td><td>${c.order.size}</td><td>${c.order.ceiling}</td>
      <td>${c.bidX ?? "pass"} → ${esc(name(c.winnerX, botX.name, c.opponent))}</td>
      <td>${c.bidY ?? "pass"} → ${esc(name(c.winnerY, botY.name, c.opponent))}</td></tr>`).join("")}
    </table></div></div>`;
}

// ---- Wiring ----
function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.screen === name));
}
$("tabs").addEventListener("click", (e) => { if (e.target.dataset.screen) showScreen(e.target.dataset.screen); });
$("arena-new").onclick = () => newArenaDuel(0);
$("arena-step").onclick = () => { stopPlay(); arenaStep = Math.min(60, arenaStep + 1); renderArena(); };
$("arena-back").onclick = () => { stopPlay(); arenaStep = Math.max(0, arenaStep - 1); renderArena(); };
$("arena-play").onclick = () => {
  if (arenaTimer) return stopPlay();
  if (arenaStep >= 60) arenaStep = 0;
  $("arena-play").textContent = "⏸ Pause";
  arenaTimer = setInterval(() => {
    arenaStep = Math.min(60, arenaStep + 1); renderArena();
    if (arenaStep >= 60) stopPlay();
  }, 650);
};
$("replay-open").onclick = () => openReplay(runDuel(
  $("replay-seed").value.trim() || "arena-42",
  findBot($("replay-bot-a").value), findBot($("replay-bot-b").value)), 0);
$("replay-step").onclick = () => { replayStep = Math.min(60, replayStep + 1); renderReplay(); };
$("replay-back").onclick = () => { replayStep = Math.max(0, replayStep - 1); renderReplay(); };
$("replay-slider").oninput = (e) => { replayStep = Number(e.target.value); renderReplay(); };
$("league-run").onclick = renderLeague;
$("compare-run").onclick = renderCompare;
$("compare-export").onclick = () => { $("compare-export-text").value = exportDuelLogJson(arenaLog); };
$("dev-export").onclick = () => { $("dev-json").value = exportDuelLogJson(arenaLog); $("dev-note").textContent = `Exported seed ${arenaLog.seed}, hash ${arenaLog.hash}.`; };
$("dev-download").onclick = () => {
  const blob = new Blob([exportDuelLogJson(arenaLog)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `botarena-${arenaLog.seed}-${arenaLog.hash}.json`; a.click();
  URL.revokeObjectURL(a.href);
};
$("dev-import").onclick = () => {
  try {
    const log = importDuelLogJson($("dev-json").value);
    openReplay(log, 30); showScreen("replay");
    $("dev-note").textContent = `Imported seed ${log.seed}, hash verified ${log.hash}.`;
  } catch (err) { $("dev-note").textContent = "Import refused: " + err.message; }
};
$("custom-share").oninput = (e) => { $("custom-share-val").textContent = e.target.value + "%"; };
$("custom-add").onclick = () => {
  const bot = makeCustomBot({ name: $("custom-name").value.trim() || "My Bot",
    marginShare: Number($("custom-share").value) / 100,
    minHeadroom: Number($("custom-headroom").value) || 3 });
  if (!allBots.some((b) => b.id === bot.id)) allBots.push(bot);
  fillPickers();
  $("arena-bot-a").value = bot.id; newArenaDuel(0);
  $("custom-note").textContent = `${bot.name} added and placed in the Arena as Bot A. ${bot.blurb}`;
};

// ---- Boot, honouring ?screen=&seed=&step= for screenshots and deep links ----
fillPickers();
$("arena-bot-a").value = "taktik-v2"; $("arena-bot-b").value = "sprint";
$("replay-bot-a").value = "taktik-v2"; $("replay-bot-b").value = "sprint";
$("compare-x").value = "taktik-v1"; $("compare-y").value = "taktik-v2";
const params = new URLSearchParams(location.search);
if (params.get("seed")) { $("arena-seed").value = params.get("seed"); $("replay-seed").value = params.get("seed"); }
newArenaDuel(Math.min(60, Math.max(0, Number(params.get("step")) || 0)));
openReplay(runDuel($("replay-seed").value, findBot("taktik-v2"), findBot("sprint")),
  Math.min(60, Math.max(0, Number(params.get("rstep")) || 0)));
renderLeague();
renderCompare();
if (params.get("screen")) showScreen(params.get("screen"));
