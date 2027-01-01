// Keeps one screen and the server in step. It has no knowledge of React, the
// store or Supabase, so two of them can be run against one database in tests.
import { PlannerData } from "@/lib/dataPortability";
import { Conflict, merge, Side } from "@/lib/repository/merge";
import { Backend, loadAccount, Loaded, saveChanges, Stale } from "@/lib/repository/sync";

export type EngineStatus = {
  state: "saved" | "saving" | "error" | "conflict";
  conflicts: Conflict[];
  theirs?: PlannerData; // to name what the conflicts refer to
  dropped: number; // additions that couldn't be kept since the last notice
};

export function createEngine(options: {
  backend: Backend;
  accountId: string;
  userId: string;
  loaded: Loaded;
  read: () => PlannerData;
  write: (data: PlannerData) => void;
  busy?: () => boolean; // true while it would disturb the person to refresh
  readOnly?: boolean; // a viewer: only ever receive
  report: (status: EngineStatus) => void;
}) {
  const { backend, accountId, userId, read, write, report } = options;
  let { versions } = options.loaded;
  const { canViewCost } = options.loaded;
  let base = read();
  let notified = false; // someone else changed something
  let stale = false; // our own write was refused as out of date
  let running: Promise<void> | undefined;
  let waiting: { choices: Map<string, Side> } | undefined;
  let failed = false;
  let dropped = 0;

  const status = (state: EngineStatus["state"], conflicts: Conflict[] = [], theirs?: PlannerData) =>
    report({ state, conflicts, theirs, dropped });

  // Brings the server's changes onto the screen. False if the person has to choose.
  async function refresh(choices: Map<string, Side>): Promise<boolean> {
    const theirs = await loadAccount(backend, accountId, userId);
    const result = merge(base, read(), theirs.data, choices);
    if (result.conflicts.length > 0) {
      waiting = { choices };
      status("conflict", result.conflicts, theirs.data);
      return false;
    }
    dropped += result.dropped;
    versions = theirs.versions;
    base = theirs.data;
    write(result.data);
    return true;
  }

  async function run(choices: Map<string, Side>) {
    if (options.readOnly) {
      while (notified && !options.busy?.()) {
        notified = false;
        base = (await loadAccount(backend, accountId, userId)).data;
        write(base);
      }
      return status("saved");
    }
    let refused = 0;
    while (!failed && !waiting) {
      // A passive refresh waits while a form is open; a needed one doesn't.
      if (stale || (notified && !options.busy?.())) {
        stale = false;
        notified = false;
        if (!(await refresh(choices))) return;
        continue;
      }
      const next = read();
      if (JSON.stringify(next) === JSON.stringify(base)) break;
      status("saving");
      try {
        await saveChanges({ backend, accountId, before: base, after: next, versions, canViewCost });
        base = next;
      } catch (error) {
        if (!(error instanceof Stale) || ++refused > 5) throw error;
        stale = true;
      }
    }
    if (!failed && !waiting) status("saved");
  }

  function pump(choices = new Map<string, Side>()): Promise<void> {
    if (running) return running;
    running = run(choices)
      .catch((error) => {
        // How much was written is unknown, so stop and read again.
        console.error(error);
        failed = true;
        status("error");
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }

  // Also covers a change made just as the previous round ended.
  const settle = async (choices?: Map<string, Side>) => {
    await pump(choices);
    if (!failed && !waiting && (stale || JSON.stringify(read()) !== JSON.stringify(base))) await pump();
  };

  return {
    localChanged: () => settle(),
    remoteChanged: () => {
      notified = true;
      return settle();
    },
    // Call again when `busy` may have ended.
    retry: () => (notified ? settle() : Promise.resolve()),
    resolve: (choices: Map<string, Side>) => {
      const all = new Map([...(waiting?.choices ?? []), ...choices]);
      waiting = undefined;
      stale = true;
      return settle(all);
    },
  };
}
