"use client";

import { useSyncExternalStore } from "react";
import { ContractsView } from "@/components/contracts/ContractsView";

const subscribeNothing = () => () => {};

export default function ContractsPage() {
  // Saved data and today's date are only known in the browser.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return isClient ? <ContractsView /> : <div className="min-h-screen bg-gray-50" />;
}
