"use client";

import { useSyncExternalStore } from "react";
import { GanttView } from "@/components/gantt/GanttView";

const subscribeNothing = () => () => {};

export default function GanttPage() {
  // Saved data and today's date are only known in the browser.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return isClient ? <GanttView /> : <div className="min-h-screen bg-gray-50" />;
}
