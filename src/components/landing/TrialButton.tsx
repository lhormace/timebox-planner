"use client";

import { startTrial } from "@/lib/trial";

export function TrialButton({ className }: { className: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        startTrial();
        // The top page then opens the app itself.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is wanted
        window.location.assign(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`);
      }}
    >
      登録せずに試す
    </button>
  );
}
