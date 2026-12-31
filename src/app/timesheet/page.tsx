"use client";

import { useSyncExternalStore } from "react";
import { Timesheet } from "@/components/timesheet/Timesheet";

const subscribeNothing = () => () => {};

export default function TimesheetPage() {
  // Saved data and today's date are only known in the browser.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return isClient ? <Timesheet /> : <div className="min-h-screen bg-gray-50" />;
}
