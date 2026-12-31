import { createJSONStorage, StateStorage } from "zustand/middleware";

export const STORAGE_KEY = "timebox-planner";
export const BACKUP_KEY = "timebox-planner-backup-v0";

// Set when saved data couldn't be converted and couldn't be copied aside
// either. Writing is then stopped so the original stays untouched.
let readOnly = false;

export function keepBackup(): void {
  try {
    const original = localStorage.getItem(STORAGE_KEY);
    if (original !== null) localStorage.setItem(BACKUP_KEY, original);
  } catch {
    readOnly = true;
  }
}

export function isReadOnly(): boolean {
  return readOnly;
}

// Set while the browser refuses to store the data, e.g. when it is full.
let saveFailed = false;
const listeners = new Set<() => void>();

function setSaveFailed(value: boolean) {
  if (saveFailed === value) return;
  saveFailed = value;
  listeners.forEach((listener) => listener());
}

export const isSaveFailed = () => saveFailed;
export function subscribeSaveFailed(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const storage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    if (readOnly) return;
    try {
      localStorage.setItem(name, value);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
};

export const plannerStorage = createJSONStorage(() => storage);
