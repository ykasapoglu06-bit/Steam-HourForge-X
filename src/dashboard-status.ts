import { createHash, randomUUID } from "node:crypto";
import type { AccountState } from "./account.js";

function splitAccount(state: Readonly<AccountState>) {
  const {
    library, queue, cardQueue, eligibleCardQueue, manualGames, achievements,
    completedGoalIds, hourGoals, goalPace, gameOrder, qrCode, events = [], ...summary
  } = state;
  return {
    summary: { ...summary, libraryCount: library?.length ?? 0, events: [] as AccountState["events"] },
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

type NotificationSummary = Pick<AccountState, 'name' | 'label' | 'events'>;

function recentEvents(states: readonly Readonly<AccountState>[], accounts: NotificationSummary[], alertsOnly=false) {
  const recent = states.flatMap(({ events = [] }, i) => events.map(event => ({i, event})));
  recent.sort((a, b) => b.event.at - a.event.at);
  for (const { i, event } of recent.slice(0, 100)) {
    if (alertsOnly && !['goalReached','cardsEmpty','disconnected'].includes(event.kind)) continue;
    accounts[i]!.events.push(event);
  }
}

export function createStatusReader() {
  // A browser can stay open across a dashboard restart.
  const instance = randomUUID();
  return (states: readonly Readonly<AccountState>[], params = new URLSearchParams()): DashboardStatus | {
    accounts: NotificationSummary[], selected: null, revision: null, detail?: never
  } => {
    // Minimized windows only need the same alert history as the full dashboard.
    // Don't serialize a library, queues or QR challenges while the panel is hidden.
    if (params.get('background') === '1') {
      const accounts: NotificationSummary[] = states.map(({name,label}) => ({name,label,events:[]}));
      recentEvents(states, accounts, true);
      return {accounts, selected:null, revision:null};
    }
    const parts = states.map(splitAccount);
    const accounts = parts.map(part => part.summary);
    const requested = params.get("selected");
    const current = parts.find(part => part.summary.name === requested) ?? parts[0];
    if (!current) return { accounts, selected: null, revision: null };

    // The health view shows the latest 100 events across all accounts.
    recentEvents(states, accounts);

    // AccountState is mutable, including nested rows. Inspect only the selected
    // account's detail and keep no copies of libraries or QR codes between polls.
    const { summary: { name: selected }, detail } = current;
    const revision = createHash("sha256").update(instance).update(JSON.stringify([selected, detail])).digest("hex");
    const unchanged = requested === selected && params.get("revision") === revision;
    return { accounts, selected, revision, ...(unchanged ? {} : { detail }) };
  };
}
