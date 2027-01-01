// While signed in, the store is filled from the server and kept in step with it.
import { create } from "zustand";
import { PlannerData } from "@/lib/dataPortability";
import { pickContracts } from "@/lib/contracts";
import { createEngine, EngineStatus } from "@/lib/repository/engine";
import { Side } from "@/lib/repository/merge";
import { Backend, loadAccount } from "@/lib/repository/sync";
import { pauseStorage } from "@/lib/storage";
import { usePlannerStore } from "@/store/usePlannerStore";

type Account = { id: string; name: string; role?: string };

type ServerStatus = EngineStatus & {
  accountName?: string;
  accountId?: string;
  userId?: string;
  role?: string;
  canViewCost?: boolean;
  resolve: (choices: Map<string, Side>) => void;
};
export const useServerStatus = create<ServerStatus>(() => ({
  state: "saved",
  conflicts: [],
  dropped: 0,
  resolve: () => {},
}));

const current = (): PlannerData => {
  const s = usePlannerStore.getState();
  const { members, projects, teams, tasks, settings, baselines, taskHistory, dependencies, phases, milestones } = s;
  return { members, projects, teams, tasks, settings, baselines, taskHistory, dependencies, phases, milestones, ...pickContracts(s) };
};

// Forms keep their own copy of the values, so don't change them underneath.
const formOpen = () => typeof document !== "undefined" && document.querySelector('[role="dialog"]') !== null;

const warn = (e: BeforeUnloadEvent) => {
  if (useServerStatus.getState().state !== "saved") e.preventDefault();
};

let started: Promise<void> | undefined;

// A second call while loading waits for the first, so nothing is shown early.
export function startSync(backend: Backend, account: Account, userId: string) {
  return (started ??= load(backend, account, userId).catch((error) => {
    started = undefined;
    throw error;
  }));
}

async function load(backend: Backend, account: Account, userId: string) {
  // Nothing from the server may reach the browser's saved data.
  pauseStorage();
  const loaded = await loadAccount(backend, account.id, userId);
  const holidays = usePlannerStore.getState().settings.holidays;
  usePlannerStore.setState(loaded.data);

  const engine = createEngine({
    backend,
    accountId: account.id,
    userId,
    loaded,
    read: current,
    write: (data) => usePlannerStore.setState(data),
    busy: formOpen,
    readOnly: account.role === "viewer",
    report: (status) => useServerStatus.setState(status),
  });
  useServerStatus.setState({ accountName: account.name, accountId: account.id, userId, role: account.role, canViewCost: loaded.canViewCost, resolve: (choices) => void engine.resolve(choices) });

  window.addEventListener("beforeunload", warn);
  usePlannerStore.subscribe(() => void engine.localChanged());

  // Several notices for one change are read once.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void engine.remoteChanged(), 500);
  };
  backend.subscribe?.(account.id, changed);
  // In case a notice was missed while the window was in the background.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") changed();
  });
  setInterval(() => void engine.retry(), 1000);

  // A new account has no holidays yet; give it the ones the app starts with.
  if ((account.role ?? "owner") === "owner" && loaded.version === 1 && loaded.data.settings.holidays.length === 0) {
    usePlannerStore.getState().updateSettings({ holidays });
  }
}
