// After building, run node scripts/benchmark-status.mjs. No Steam or config access.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gameRotation } from "../dist/all-games.js";
import { APP_VERSION, startDashboard } from "../dist/dashboard.js";

const now = 1798100000000;
function syntheticAccount(index) {
  const ids = Array.from({ length: 2000 }, (_, i) => 100000 + index * 2000 + i);
  const priorityGames = ids.slice(0, 4);
  const rotation = gameRotation(ids, priorityGames);
  const queue = Array.from({ length: rotation.count }, (_, i) => rotation.group(i));
  const groupById = new Map();
  queue.forEach((group, i) => {
    for (const id of group) if (!groupById.has(id)) groupById.set(id, i + 1);
  });
  const library = ids.map((appid, i) => {
    const group = groupById.get(appid);
    return {
      appid, name: "Örnek oyun " + appid, playtimeMinutes: 120 + 7 * i,
      waitReason: group === 1 ? "active" : "group", waitGroup: group === 1 ? undefined : group,
      playtimeDeltaMinutes: group === 1 ? 5 : 0, measuredAt: now,
    };
  });
  const cardQueue = library.slice(0, 50).map(({ appid, name }) => ({ appid, name, remaining: 2 }));
  return {
    name: "test-" + index, label: "Hesap " + index, enabled: true, priorityGames,
    rotationMinutes: 30, balancedRotation: false, qrCode: null, qrExpiresAt: null,
    libraryRefreshing: false, libraryCheckedAt: now, libraryError: null, steamAccountName: null,
    status: "farming", steamId: null, gamesPlaying: queue[0], isPaused: false, lastError: null,
    connectedSince: new Date(now - 3600000), mode: "hours", manualPaused: false, library,
    cardStatus: "ready", cardQueue, cardCheckedAt: now, cardError: null, batchIndex: 0,
    batchCount: queue.length, nextBatchAt: now + 1800000, lastReportedAt: now, queue, nextGames: queue[1],
    manualGames: [], achievements: { [ids[0]]: { unlocked: 2, total: 15, checkedAt: now } },
    samBusy: false, avatarUrl: null, displayName: null, vanityUrl: null, loginMethod: "credentials",
    authPhase: "idle", authChallenge: null, authError: null, eligibleGameCount: ids.length,
    completedGoalIds: [], eligiblePriorityCount: priorityGames.length, eligibleCardQueue: cardQueue,
    hourGoals: { [ids[0]]: 600 }, runtimeError: null, cardSessionDrops: 0, cardStartedAt: null,
    events: Array.from({ length: 5 }, (_, i) => ({ at: now - i * 60000, kind: "status", detail: "farming" })),
  };
}

const accounts = Array.from({ length: 20 }, (_, i) => syntheticAccount(i));
// Compare both response shapes with the same game fields and account data.
const full = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify({ app: "Steam HourForge X", version: APP_VERSION, shuttingDown: false, serverTime: Date.now(), accounts }));
});
process.env.DASHBOARD_HOST = "127.0.0.1";
const dashboard = await startDashboard({ getStates: () => accounts }, 0);

async function measure(server, params = "") {
  const url = "http://127.0.0.1:" + server.address().port + "/api/status" + params;
  const start = performance.now();
  const response = await fetch(url);
  const body = await response.text();
  const result = JSON.parse(body);
  const ms = performance.now() - start;
  assert.equal(response.status, 200);
  assert.equal(result.accounts.length, accounts.length);
  return { bytes: Buffer.byteLength(body), ms, result };
}

try {
  await new Promise((resolve, reject) => full.once("error", reject).listen(0, "127.0.0.1", resolve));
  const runs = { full: [], first: [], unchanged: [], background: [] };
  // Warm each path once. First load has no cached client revision.
  for (let i = 0; i <= 11; i++) {
    const baseline = await measure(full);
    const first = await measure(dashboard);
    assert.equal(first.result.detail.library.length, 2000);
    const { selected, revision } = first.result;
    const poll = await measure(dashboard, "?" + new URLSearchParams({ selected, revision }));
    assert.equal("detail" in poll.result, false);
    const background = await measure(dashboard, "?background=1");
    assert.equal("detail" in background.result, false);
    assert.ok(background.bytes < poll.bytes);
    if (i > 0) {
      for (const [key, { bytes, ms }] of Object.entries({ full: baseline, first, unchanged: poll, background })) {
        runs[key].push({ bytes, ms });
      }
    }
  }
  console.log("20 accounts × 2,000 games. UTF-8 JSON body bytes and median of 11 loopback HTTP requests through JSON.parse, excluding browser rendering.");
  for (const [key, values] of Object.entries(runs)) {
    values.sort((a, b) => a.ms - b.ms);
    const median = values[Math.floor(values.length / 2)];
    console.log(key, median.bytes, "bytes", median.ms.toFixed(2), "ms");
  }
} finally {
  for (const server of [dashboard, full]) {
    server.closeAllConnections();
    server.close();
  }
}
