"use client";

import { useSyncExternalStore } from "react";
import { TaskBoard } from "@/components/task/TaskBoard";

const subscribeNothing = () => () => {};

export default function TaskBoardPage() {
  // Saved data and today's date are only known in the browser.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return isClient ? <TaskBoard /> : <div className="min-h-screen bg-gray-50" />;
}
