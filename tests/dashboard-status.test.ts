import { expect, it } from "vitest";
import type { AccountState } from "../src/account.js";
import { createStatusReader } from "../src/dashboard-status.js";
import { startDashboard } from "../src/dashboard.js";

function account(name: string): AccountState {
  return {
    name, label: name, status: "farming", gamesPlaying: [42], priorityGames: [42],
    enabled: true, rotationMinutes: 30, balancedRotation: false, qrExpiresAt: null,
    libraryRefreshing: false, libraryCheckedAt: null, libraryError: null, steamAccountName: null,
    steamId: null, isPaused: false, lastError: null, connectedSince: new Date(0),
    mode: "hours", manualPaused: false, cardStatus: "ready", cardCheckedAt: 0, cardError: null,
    batchIndex: 0, batchCount: 1, nextBatchAt: null, lastReportedAt: null, nextGames: [],
    samBusy: false, avatarUrl: null, displayName: null, vanityUrl: null, loginMethod: "qr",
    authPhase: "idle", authChallenge: null, authError: null, eligibleGameCount: 1, eligiblePriorityCount: 1,
    runtimeError: null, cardSessionDrops: 0, cardStartedAt: null,
    library: [{ appid: 42, name: "Game " + name, playtimeMinutes: 7, waitReason: "active",
      playtimeDeltaMinutes: null, measuredAt: null }],
    queue: [[42]], cardQueue: [{ appid: 42, name: "Game " + name, remaining: 2 }],
    eligibleCardQueue: [], manualGames: [42], achievements: { 42: { unlocked: 1, total: 3, checkedAt: 0 } },
    completedGoalIds: [], hourGoals: { 42: 120 }, qrCode: "qr-" + name, events: [],
  };
}

function query(selected: string, revision?: string | null) {
  return new URLSearchParams({ selected, revision: revision ?? "" });
}

it("only returns notification input in the background, without traversing the selected library", () => {
  const a = account('first');
  a.events = [{at:11,kind:'goalReached',detail:'42'}, {at:10,kind:'status',detail:'offline'}];
  Object.defineProperty(a, 'library', {get(){throw Error('Accessed a hidden library');}});
  const background = createStatusReader()([a], new URLSearchParams('background=1'));
  expect(background.accounts).toEqual([{name:a.name,label:a.label,events:[a.events[0]]}]);
  expect(background.detail).toBeUndefined();
  expect(background.revision).toBeNull();
});

it("returns the first account on missing or invalid selection and handles an empty dashboard", () => {
  const read = createStatusReader();
  expect(read([])).toEqual({ accounts: [], selected: null, revision: null });
  const states = [account("first"), account("second")];
  const initial = read(states);
  expect(initial.selected).toBe("first");
  expect(initial.detail?.library).toEqual(states[0].library);
  expect(read(states, query("missing", initial.revision))).toEqual(initial);
  expect(read(states.slice(1), query("first", initial.revision))).toMatchObject({
    selected: "second", detail: { qrCode: "qr-second" },
  });
});

it("sends compact summaries without traversing unselected libraries or queues", () => {
  const other = account("other"), selected = account("selected");
  const unexpected = () => { throw new Error("serialized unselected data"); };
  Object.defineProperty(other.library, "toJSON", { value: unexpected });
  Object.defineProperty(other.queue, "toJSON", { value: unexpected });
  const result = createStatusReader()([other, selected], query(selected.name));
  for (const summary of result.accounts) {
    expect(summary).toMatchObject({ status: "farming", gamesPlaying: [42], priorityGames: [42], libraryCount: 1 });
    for (const field of Object.keys(result.detail!)) expect(summary).not.toHaveProperty(field);
  }
  expect(JSON.stringify(result)).not.toContain(other.qrCode);
  expect({ ...result.accounts[1], ...result.detail }).toMatchObject(selected);
});

it("keeps revisions scoped to the selected account even with identical details and multiple clients", () => {
  const read = createStatusReader();
  const first = account("a"), second = { ...account("a"), name: "b" };
  const states = [first, second];
  const a = read(states, query("a"));
  const b = read(states, query("b", a.revision));
  expect(b.revision).not.toBe(a.revision);
  expect(b.detail).toEqual(a.detail);
  first.status = "paused";
  second.library[0].playtimeMinutes++;
  const poll = query("a", a.revision);
  const result = read(states, poll);
  expect(result).not.toHaveProperty("detail");
  expect(result.accounts[0].status).toBe("paused");
  expect(result.revision).toBe(a.revision);
  expect(read(states, query("b", b.revision))).toHaveProperty("detail");
  expect(createStatusReader()(states, poll)).toHaveProperty("detail");
});

it("detects in-place changes and clears removed fields without resending unchanged details", () => {
  const read = createStatusReader();
  const state = account("main");
  let result = read([state]);
  const changes = [
    () => state.library[0].playtimeMinutes++,
    () => { state.library[0].waitReason = "paused"; },
    () => { state.library[0].playtimeDeltaMinutes = 0; },
    () => { state.library[0].measuredAt = 123; },
    () => state.queue[0].push(99),
    () => state.cardQueue[0].remaining--,
    () => state.eligibleCardQueue.push(state.cardQueue[0]),
    () => state.manualGames.pop(),
    () => state.achievements[42].unlocked++,
    () => state.completedGoalIds.push(42),
    () => delete state.hourGoals[42],
    () => { state.qrCode = null; },
  ];
  for (const change of changes) {
    const previous = result.revision;
    change();
    result = read([state], query(state.name, previous));
    expect(result.revision).not.toBe(previous);
    expect(result).toHaveProperty("detail");
    expect(read([state], query(state.name, result.revision))).not.toHaveProperty("detail");
  }
  expect(result.detail).toMatchObject({ qrCode: null, hourGoals: {} });
});

it("preserves the 100 latest dashboard events without mutating account history", () => {
  const states = [account("first"), account("second")];
  states.forEach((state, offset) => {
    state.events = Array.from({ length: 100 }, (_, i) => ({ at: i * 2 + offset, kind: "status", detail: state.name }));
  });
  const { accounts } = createStatusReader()(states);
  expect(accounts[0].events).toEqual(states[0].events.slice(50).reverse());
  expect(accounts[1].events).toEqual(states[1].events.slice(50).reverse());
  expect(states[0].events).toHaveLength(100);
});

it("serves revisions over HTTP and falls back after the selected account is removed", async () => {
  const states = [account("first"), account("second")];
  const manager = { getStates: () => states } as Parameters<typeof startDashboard>[0];
  const server = await startDashboard(manager, 0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a local HTTP port");
    const get = async (params: URLSearchParams) => {
      const response = await fetch("http://127.0.0.1:" + address.port + "/api/status?" + params);
      expect(response.status).toBe(200);
      return response.json();
    };
    const first = await get(query("second"));
    expect(first.detail.qrCode).toBe("qr-second");
    const poll = query(first.selected, first.revision);
    expect(await get(poll)).not.toHaveProperty("detail");
    states.pop();
    expect(await get(poll)).toMatchObject({ selected: "first", detail: { qrCode: "qr-first" } });
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
