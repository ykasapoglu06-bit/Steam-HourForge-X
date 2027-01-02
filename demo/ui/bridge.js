"use strict";
(() => {
  const memory = new Map();
  Object.defineProperty(window, "localStorage", {
    value: {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    },
  });
  if (location.search.includes("lang=en"))
    localStorage.setItem("steam-hourforge-x.language", "en");
  const tell = (s) => {
    if (parent !== window) parent.postMessage(s, location.origin);
  };
  const bus = new EventTarget();
  const send = (data) =>
    bus.dispatchEvent(new MessageEvent("message", { data }));
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: bus.addEventListener.bind(bus),
    postMessage(m) {
      if (m === "ready") {
        send("startup:off");
        send("zero:on");
      }
      if (/^(startup|zero):/.test(m) || m === "mini" || m === "full") send(m);
      if (m === "resources") send("resources:86:0.4:12");
      if (m === "cache") send("cache:ok");
      if (/^(print|repair|rollback|backups|delay:|context:|notify:)/.test(m)) {
        send("system:" + m + " ✓");
        tell("notice:Demo · " + m);
      }
      tell(m);
    },
  };
  const fields = {
    steamUsername: "HourForge_Demo",
    steamPassword: "DEMO_ONLY",
    guardCode: "DEMO1",
    setPin: "123456",
    checkPin: "123456",
    unlockPin: "123456",
  };
  function fill() {
    for (const [id, value] of Object.entries(fields)) {
      const field = document.getElementById(id);
      if (field) {
        field.readOnly = true;
        field.autocomplete = "off";
        field.removeAttribute("name");
        field.value = value;
      }
    }
  }
  new MutationObserver(fill).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  addEventListener("submit", fill, true);
  addEventListener("focusin", (e) => {
    if (Object.hasOwn(fields, e.target.id)) fill();
  });
  HTMLAnchorElement.prototype.click = function () {
    tell("notice:Demo � " + (this.download || this.hostname));
  };
  addEventListener(
    "click",
    (e) => {
      const a = e.target.closest("a");
      if (a) {
        e.preventDefault();
        tell("notice:Demo · " + (a.download || a.hostname));
      }
      if (e.target.matches("input[type=file]")) {
        e.preventDefault();
        const input = e.target;
        const wall = input.id === "wall";
        const content = wall
          ? '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#102b44"/></svg>'
          : JSON.stringify({
              format: "theme-1",
              surface: "#081422",
              accent: "#76dcff",
            });
        const file = new File([content], "demo", {
          type: wall ? "image/svg+xml" : "application/json",
        });
        Object.defineProperty(input, "files", {
          configurable: true,
          value: [file],
        });
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    },
    true,
  );
  const accounts = sampleAccounts(),
    profiles = {},
    pair = { enabled: false, devices: [] };
  let serial = 2,
    locked = false,
    backup,
    move,
    shutdown = false;
  function permitted(p, now) {
    if (!p.enabled) return true;
    const index = (now.getDay() + 6) % 7,
      today = p.week[index],
      prev = p.week[(index + 6) % 7],
      min = now.getHours() * 60 + now.getMinutes();
    if (prev && prev.from > prev.to && min < prev.to) return true;
    if (!today) return false;
    return (
      today.from === today.to ||
      (min >= today.from && (today.to < today.from || min < today.to))
    );
  }

  function schedule(a) {
    const meta = profiles[a.name];
    if (!meta || !a.connectedSince) return;
    a.schedulePaused = !permitted(meta, new Date());
    a.isPaused = a.schedulePaused || a.manualPaused;
    a.status = a.isPaused ? "paused" : "farming";
  }
  function connect(a) {
    Object.assign(a, {
      connectedSince: new Date(),
      needsSignIn: false,
      authPhase: "idle",
      status: "farming",
      isPaused: false,
      manualPaused: false,
      qrCode: null,
    });
  }
  function control(a, op) {
    if (op === "stop" || op === "logout") {
      if (a.connectedSince)
        a.events.unshift({ at: Date.now(), kind: "disconnected", detail: "" });
      Object.assign(a, {
        status: "offline",
        connectedSince: null,
        authPhase: "idle",
        qrCode: null,
        needsSignIn: op === "logout" || !!a.needsSignIn,
      });
      if (op === "logout") delete a.steamId;
      return;
    }
    if (op === "start" && !a.needsSignIn) connect(a);
    if (["pause", "resume"].includes(op) && a.connectedSince) {
      a.manualPaused = a.isPaused = op === "pause";
      a.status = a.isPaused ? "paused" : "farming";
    }
    if (["hours", "cards", "fixed"].includes(op)) a.mode = op;
    if (op === "refreshCards") {
      a.cardStatus = "checking";
      setTimeout(() => {
        a.cardStatus = "ready";
        a.cardCheckedAt = Date.now();
      }, 1100);
    }
    if (op === "refreshLibrary") {
      a.libraryRefreshing = true;
      setTimeout(() => {
        a.libraryRefreshing = false;
        a.libraryCheckedAt = Date.now();
      }, 1100);
    }
    if (op === "next") {
      a.batchIndex = (a.batchIndex + 1) % a.queue.length;
      a.nextGames = a.queue[(a.batchIndex + 1) % a.queue.length];
      a.nextBatchAt = Date.now() + a.rotationMinutes * 60000;
    }
    if (["hours", "cards", "fixed", "next", "start"].includes(op)) {
      const ids =
        a.mode === "fixed"
          ? a.priorityGames
          : a.mode === "cards"
            ? a.cardQueue.map((x) => x.appid)
            : a.queue[a.batchIndex];
      a.gamesPlaying = ids.filter((id) => !a.completedGoalIds.includes(id));
      for (const g of a.library)
        g.waitReason = a.gamesPlaying.includes(g.appid)
          ? "active"
          : a.completedGoalIds.includes(g.appid)
            ? "goal"
            : "group";
    }
  }
  function goals(a, ids, minutes, pace) {
    for (const id of ids) {
      if (minutes == null) {
        delete a.hourGoals[id];
        delete a.goalPace[id];
      } else {
        a.hourGoals[id] = minutes;
        if (pace != null) a.goalPace[id] = pace;
      }
    }
    const done = a.library.filter(
      (g) => a.hourGoals[g.appid] && g.playtimeMinutes >= a.hourGoals[g.appid],
    );
    for (const g of done)
      if (!a.completedGoalIds.includes(g.appid))
        a.events.unshift({
          at: Date.now(),
          kind: "goalReached",
          detail: String(g.appid),
        });
    a.completedGoalIds = done.map((g) => g.appid);
    a.eligibleGameCount = a.library.length - done.length;
    a.eligiblePriorityCount = a.priorityGames.filter(
      (id) => !a.completedGoalIds.includes(id),
    ).length;
    control(a, a.mode);
  }
  function stats(a, i) {
    const days = {};
    for (let n = 0; n < 30; n++) {
      const d = new Date();
      d.setDate(d.getDate() - n);
      const minutes = 30 + ((n * 47 + i * 81) % 210);
      days[d.toLocaleDateString("sv-SE")] = {
        minutes,
        games: { 100: minutes - 15, 101: 15 },
      };
    }
    return {
      name: a.name,
      label: a.label,
      days,
      historyOK: true,
      games: a.library.length,
      minutes: a.library.reduce((s, g) => s + g.playtimeMinutes, 0),
      totals: Object.values(a.achievements).reduce(
        ([x, y], r) => [x + r.unlocked, y + r.total],
        [0, 0],
      ),
    };
  }
  function preview(list) {
    return {
      accounts: list.map((a) => ({
        ...a,
        exists: accounts.some((x) => x.name === a.name),
        games: a.library.length,
        priorities: a.priorityGames.length,
        manualGames: a.manualGames.length,
        goals: Object.keys(a.hourGoals).length,
      })),
    };
  }
  function studio(a, b) {
    switch (b.action) {
      case "profiles":
        return { profiles, protected: locked };
      case "profile":
        profiles[b.name] = b.meta;
        break;
      case "goals":
        goals(a, b.ids, b.minutes);
        break;
      case "report":
        return {
          events: a.events,
          weights: accounts.map((x) => ({
            label: x.label,
            kb: 8,
            active: x.gamesPlaying.length,
            micros: 350,
          })),
          common: a.library
            .filter((g) =>
              accounts.every((x) => x.library.some((y) => y.appid === g.appid)),
            )
            .map((g) => g.name),
          spans: Object.entries(stats(a, 0).days).map(([day, r]) => ({
            day,
            local: 0,
            app: r.minutes * 60,
          })),
        };
      case "pin":
        locked = !!b.pin;
        break;
      case "lock":
        break;
      case "move":
        move = structuredClone(accounts);
        return { sample: true };
      case "preview":
        return preview(move || sampleAccounts());
      case "import":
        accounts.splice(
          0,
          accounts.length,
          ...structuredClone(move || sampleAccounts()),
        );
        accounts.forEach((a) => control(a, "logout"));
        break;
      case "audit":
        return {
          version: "4.0.1",
          steam: true,
          missing: [],
          accounts: accounts.length,
        };
      case "point":
        break;
      case "phone-on":
        Object.assign(pair, {
          enabled: true,
          qr: "./qr.png",
          fingerprint: "DEMO",
          pending: "123456",
        });
        return pair;
      case "phone-off":
        Object.assign(pair, {
          enabled: false,
          qr: null,
          pending: null,
          devices: [],
        });
        return pair;
      case "phone-approve":
        pair.devices.push(pair.pending);
        pair.pending = null;
        pair.qr = null;
        return pair;
      case "phone-revoke":
        pair.devices = pair.devices.filter((c) => c !== b.code);
        return pair;
      case "phone-state":
        return pair;
      default:
        throw Error("OPERATION_FAILED");
    }
  }
  function route(path, b, q) {
    const a = accounts.find((x) => x.name === b.name);
    const id = b.appid;
    switch (path) {
      case "status": {
        accounts.forEach(schedule);
        const selected =
          accounts.find((x) => x.name === q.get("selected")) || accounts[0];
        return {
          version: "4.0.1",
          accounts,
          selected: selected?.name,
          detail: selected,
          revision: "demo",
        };
      }
      case "control":
        for (const x of b.name === "*" ? accounts : [a]) control(x, b.action);
        break;
      case "accounts": {
        const x = sampleAccounts()[0];
        x.name = "sample" + serial++;
        x.label = b.label || x.name;
        control(x, "logout");
        accounts.push(x);
        return { name: x.name };
      }
      case "remove-account":
        if (a) accounts.splice(accounts.indexOf(a), 1);
        break;
      case "login":
        a.status = "connecting";
        if (b.method === "qr") {
          a.authPhase = "qr";
          a.qrCode = "./qr.png";
          setTimeout(() => {
            if (a.authPhase === "qr") {
              connect(a);
              a.steamId = "00000000000000001";
            }
          }, 4500);
        } else {
          a.authPhase = "guard";
          a.authChallenge = { methods: ["authenticator", "approval"] };
        }
        break;
      case "guard":
        connect(a);
        a.steamId = "00000000000000001";
        break;
      case "token-storage":
        if (b.enabled !== undefined) a.protected = b.enabled;
        return { storage: a.protected ? "protected" : "available" };
      case "preferences":
        Object.assign(a, b.preferences);
        goals(a, []);
        break;
      case "work-profile":
        if (b.profile === "save") {
          a.hasCustomProfile = true;
          a.saved = {
            gameOrder: [...a.gameOrder],
            mode: a.mode,
            balancedRotation: a.balancedRotation,
            rotationMinutes: a.rotationMinutes,
            priorityGames: [...a.priorityGames],
          };
        } else if (b.profile === "custom") Object.assign(a, a.saved);
        else {
          a.balancedRotation = b.profile === "balanced";
          control(
            a,
            { selected: "fixed", balanced: "hours" }[b.profile] || b.profile,
          );
        }
        goals(a, []);
        break;
      case "profile":
        if (
          !/^(?:[a-z0-9_-]{1,64}|https?:\/\/steamcommunity\.com\/(?:id|profiles)\/[a-z0-9_-]{1,64}\/?)$/i.test(
            b.profile,
          )
        )
          throw Error("PROFILE_INVALID");
        return {
          games: sampleAccounts()[0].library.map((g) => ({
            ...g,
            appid: g.appid + 1000,
          })),
        };
      case "games":
        if (!a.library.some((g) => g.appid === id)) {
          const title = sampleAccounts()[0].library.find(
            (g) => g.appid + 1000 === id,
          )?.name;
          a.library.push({
            appid: id,
            name: title || "App " + id,
            playtimeMinutes: 0,
            waitReason: "group",
            waitGroup: 2,
          });
          a.manualGames.push(id);
          a.queue.at(-1).push(id);
          a.eligibleGameCount++;
        }
        break;
      case "goal":
        goals(a, [id], b.minutes, b.dailyMinutes);
        break;
      case "achievements":
      case "achievement-preview":
      case "achievement-complete": {
        const r = (a.achievements[id] ??= { unlocked: 2, total: 10 });
        if (path === "achievement-complete") {
          const completed = b.ids?.length ?? r.total - r.unlocked;
          r.unlocked += completed;
          return { completed, rejected: 0 };
        }
        return {
          appid: id,
          nonce: r.total > r.unlocked ? "demo" : null,
          expiresAt: Date.now() + 120000,
          achievements: Array.from({ length: r.total }, (_, i) => ({
            id: "DEMO_" + i,
            name: "Achievement " + (i + 1),
            unlocked: i < r.unlocked,
          })),
        };
      }
      case "smart":
        if (b.action === "stats") return accounts.map(stats);
        return {
          mb: 14,
          missing: [],
          steam: true,
          checked: true,
          standardPath: true,
          backup: new Date().toLocaleDateString(),
        };
      case "studio":
        return studio(a, b);
      case "unlock":
        return { key: "sample" };
      case "backup":
        backup = structuredClone(accounts);
        return { sample: true };
      case "backup-preview":
        return preview(backup || sampleAccounts());
      case "backup-restore":
        accounts.splice(
          0,
          accounts.length,
          ...structuredClone(backup || sampleAccounts()),
        );
        break;
      case "shutdown":
        shutdown = true;
        break;
      default:
        throw Error("OPERATION_FAILED");
    }
  }
  window.fetch = async (path, opts = {}) => {
    if (shutdown) throw Error("OFFLINE");
    const url = new URL(path, location.href);
    if (opts.body) await new Promise((done) => setTimeout(done, 180));
    try {
      return Response.json(
        route(
          url.pathname.slice(5),
          JSON.parse(opts.body || "{}"),
          url.searchParams,
        ) || { ok: true },
      );
    } catch (err) {
      return Response.json({ error: err.message }, { status: 400 });
    }
  };
  setInterval(() => {
    for (const a of accounts)
      if (a.status === "farming" && !shutdown) {
        for (const g of a.library)
          if (a.gamesPlaying.includes(g.appid)) {
            g.playtimeMinutes++;
            g.measuredAt = Date.now();
          }
        if (a.nextBatchAt <= Date.now()) control(a, "next");
        goals(a, []);
      }
  }, 60000);
})();
