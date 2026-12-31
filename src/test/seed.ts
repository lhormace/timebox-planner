// Shared setup of the screen tests: a fresh store with two members and a task.
import { usePlannerStore } from "@/store/usePlannerStore";
import { member, task } from "@/lib/testFixtures";
import { Task } from "@/types";

export function seed(patch: Partial<Task> = {}) {
  localStorage.clear();
  usePlannerStore.getState().resetAll();
  usePlannerStore.setState({ members: [member("a", 40000), member("b")], tasks: [task(patch)] });
}

export const storedTask = () => usePlannerStore.getState().tasks[0];
