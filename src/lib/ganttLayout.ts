import { ScheduledTask } from "@/lib/criticalPath";
import { Dependency } from "@/types";

export const DAY_WIDTH = 24;
export const ROW_HEIGHT = 30;
const BAR_HEIGHT = 16;

export type Bar = { taskId: string; x: number; y: number; width: number; height: number };

export const dayX = (day: number) => (day - 1) * DAY_WIDTH;

// One bar per row that has a schedule; other rows (headings) stay empty.
export function layoutBars(rows: (string | undefined)[], scheduled: Pick<ScheduledTask, "taskId" | "es" | "ef">[]): Bar[] {
  const byId = new Map(scheduled.map((s) => [s.taskId, s]));
  return rows.flatMap((taskId, index) => {
    const s = taskId ? byId.get(taskId) : undefined;
    if (!s) return [];
    return [
      {
        taskId: s.taskId,
        x: dayX(s.es),
        y: index * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2,
        width: (s.ef - s.es + 1) * DAY_WIDTH,
        height: BAR_HEIGHT,
      },
    ];
  });
}

// SVG paths from the end of a predecessor to the start of its successor.
export function layoutArrows(bars: Bar[], deps: Dependency[]) {
  const byId = new Map(bars.map((b) => [b.taskId, b]));
  return deps.flatMap(({ predecessorId, successorId }) => {
    const from = byId.get(predecessorId);
    const to = byId.get(successorId);
    if (!from || !to) return [];
    const x1 = from.x + from.width;
    const y1 = from.y + from.height / 2;
    const y2 = to.y + to.height / 2;
    const elbow = x1 + 6;
    // Go back between the rows when the successor starts too early.
    const path =
      to.x >= elbow + 4
        ? `M${x1} ${y1}H${elbow}V${y2}H${to.x}`
        : `M${x1} ${y1}H${elbow}V${(y1 + y2) / 2}H${to.x - 8}V${y2}H${to.x}`;
    return [{ predecessorId, successorId, path }];
  });
}
