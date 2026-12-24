import { createHash, randomUUID } from "node:crypto";
import type { AccountState } from "./account.js";

function splitAccount(state: Readonly<AccountState>) {
  const {
    library, queue, cardQueue, eligibleCardQueue, manualGames, achievements,
    completedGoalIds, hourGoals, goalPace, gameOrder, qrCode, events = [], ...summary
  } = state;
  return {
    summary: { ...summary, libraryCount: library?.length ?? 0, events: [] as AccountState["events"] },
    events,
    detail: {
      library, queue, cardQueue, eligibleCardQueue, manualGames, achievements,
      completedGoalIds, hourGoals, goalPace, gameOrder, qrCode,
    },
  };
}

type AccountParts = ReturnType<typeof splitAccount>;
interface DashboardStatus {
  accounts: AccountParts["summary"][];
  selected: string | null;
  revision: string | null;
  detail?: AccountParts["detail"];
}

export function createStatusReader() {
  // A browser can stay open across a dashboard restart.
  const instance = randomUUID();
  return (states: readonly Readonly<AccountState>[], params = new URLSearchParams()): DashboardStatus => {
    const parts = states.map(splitAccount);
    const accounts = parts.map(part => part.summary);
    const requested = params.get("selected");
    const current = parts.find(part => part.summary.name === requested) ?? parts[0];
    if (!current) return { accounts, selected: null, revision: null };

    // The health view shows the latest 100 events across all accounts.
    const recent = parts.flatMap(({ summary, events }) => events.map(event => ({ summary, event })));
    recent.sort((a, b) => b.event.at - a.event.at);
    for (const { summary, event } of recent.slice(0, 100)) summary.events.push(event);

    // AccountState is mutable, including nested rows. Inspect only the selected
    // account's detail and keep no copies of libraries or QR codes between polls.
    const { summary: { name: selected }, detail } = current;
    const revision = createHash("sha256").update(instance).update(JSON.stringify([selected, detail])).digest("hex");
    const unchanged = requested === selected && params.get("revision") === revision;
    return { accounts, selected, revision, ...(unchanged ? {} : { detail }) };
  };
}
