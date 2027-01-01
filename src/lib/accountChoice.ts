// Which account this browser shows, for people who belong to more than one.
const KEY = "timebox-planner-account";

export function chooseAccount<T extends { id: string }>(accounts: T[], chosen = localStorage.getItem(KEY)): T {
  return accounts.find((a) => a.id === chosen) ?? accounts[0];
}

export const rememberAccount = (id: string) => localStorage.setItem(KEY, id);
