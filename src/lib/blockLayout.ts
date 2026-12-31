import { roundHours } from "@/lib/dates";
import { Placement } from "@/types";

export const PX_PER_HOUR = 14;
const CAPACITY_HOURS = 8;

export type BlockLayout = {
  heightPx: number; // the larger of planned and actual
  plannedPx: number;
  actualPx: number; // the part of the actual that was planned
  overPx: number; // the part of the actual beyond the plan
  state: "planned" | "under" | "exact" | "over" | "unplanned";
  label: string;
};

export function layoutBlock({ hours, actualHours }: Placement): BlockLayout {
  const actual = actualHours ?? 0;
  const state =
    actualHours === undefined
      ? "planned"
      : hours === 0
        ? "unplanned"
        : actual < hours
          ? "under"
          : actual > hours
            ? "over"
            : "exact";
  const label = {
    planned: `${hours}h`,
    under: `${actual}/${hours}h`,
    exact: `${actual}/${hours}h`,
    over: `${actual}/${hours}h +${roundHours(actual - hours)}`,
    unplanned: `予定外 ${actual}h`,
  }[state];
  return {
    heightPx: Math.max(hours, actual) * PX_PER_HOUR,
    plannedPx: hours * PX_PER_HOUR,
    actualPx: Math.min(hours, actual) * PX_PER_HOUR,
    overPx: Math.max(0, actual - hours) * PX_PER_HOUR,
    state,
    label,
  };
}

// A row is as tall as its fullest day or highest capacity line, at least 8h.
export function layoutRow(placementsByDay: Placement[][], capacities: number[] = []) {
  const capacityLinesPx = placementsByDay.map((_, i) => (capacities[i] ?? CAPACITY_HOURS) * PX_PER_HOUR);
  const heights = placementsByDay.map((day) =>
    day.reduce((s, p) => s + layoutBlock(p).heightPx, 0)
  );
  return {
    heightPx: Math.max(CAPACITY_HOURS * PX_PER_HOUR, ...capacityLinesPx, ...heights),
    capacityLinesPx,
  };
}
