// Using the app without signing in: the data stays in this browser, as it did
// before there were accounts.
const KEY = "timebox-planner-trial";

export const isTrial = () => localStorage.getItem(KEY) === "1";
export const startTrial = () => localStorage.setItem(KEY, "1");
// The data the person made is left where it is.
export const endTrial = () => localStorage.removeItem(KEY);
