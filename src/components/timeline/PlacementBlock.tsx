import { MouseEvent } from "react";
import { BlockLayout } from "@/lib/blockLayout";
import { taskBlockStyle } from "@/lib/taskStyle";
import { TaskTexture } from "@/types";
import { cn } from "@/lib/utils";

type Props = {
  layout: BlockLayout;
  color: string;
  texture: TaskTexture | undefined;
  projectName: string;
  taskTitle: string;
  title: string;
  className?: string;
  // A plan with no actual yet: still ahead, or past and waiting to be entered.
  pending?: "future" | "unrecorded";
  onMouseDown: (e: MouseEvent) => void;
  onClick: (e: MouseEvent) => void;
};

// Unlike the "stripes" texture, the overrun hatching leans the other way and
// is finer, so the two can't be mistaken for each other.
const hatching = (color: string) =>
  `repeating-linear-gradient(-45deg, ${color} 0 2px, #ffffff 2px 5px)`;

// Draws plan, actual and overrun on top of each other, from the bottom up.
export function PlacementBlock({
  layout,
  color,
  texture,
  projectName,
  taskTitle,
  title,
  className,
  pending,
  onMouseDown,
  onClick,
}: Props) {
  const { heightPx, plannedPx, actualPx, overPx, state, label } = layout;
  if (heightPx === 0) return null;
  const pale = state === "planned" && pending !== undefined;
  const solid = state === "planned" || state === "exact";
  const textClass = cn(
    "block max-w-full truncate leading-tight",
    pale ? "text-gray-800" : "text-white",
    !solid && "w-fit rounded-sm bg-black/60 px-0.5"
  );

  return (
    <div
      className={cn("relative w-full flex-shrink-0 overflow-hidden", className)}
      style={{ height: heightPx }}
      title={title}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      {pale ? (
        <>
          {/* The texture stays, faintly, so tasks can still be told apart. */}
          <div className="absolute inset-0 opacity-25" style={taskBlockStyle(color, texture)} />
          <div
            className={cn("absolute inset-0 border-[1.5px]", pending === "unrecorded" && "border-dashed")}
            style={{ borderColor: pending === "unrecorded" ? "#b45309" : color }}
          />
        </>
      ) : state === "planned" ? (
        <div className="absolute inset-0" style={taskBlockStyle(color, texture)} />
      ) : (
        <>
          {plannedPx > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 border"
              style={{ height: plannedPx, borderColor: color, backgroundColor: `${color}40` }}
            />
          )}
          {actualPx > 0 && (
            <div
              className="absolute inset-x-0 bottom-0"
              style={{ height: actualPx, ...taskBlockStyle(color, texture) }}
            />
          )}
          {overPx > 0 && (
            <div
              className="absolute inset-x-0 border border-dashed"
              style={{
                bottom: plannedPx,
                height: overPx,
                borderColor: color,
                backgroundImage: hatching(color),
              }}
            />
          )}
        </>
      )}
      {heightPx >= 20 && (
        <div className="relative px-1 pt-0.5">
          <span className={cn(textClass, "text-[9px]")}>{pending === "unrecorded" && "✎ "}{projectName}</span>
          {/* The hours get their own line so narrow columns don't cut them off. */}
          {heightPx >= 40 ? (
            <>
              <span className={cn(textClass, "text-[10px]")}>{taskTitle}</span>
              <span className={cn(textClass, "text-[10px]")}>{label}</span>
            </>
          ) : (
            <span className={cn(textClass, "text-[10px]")}>
              {taskTitle} {label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
