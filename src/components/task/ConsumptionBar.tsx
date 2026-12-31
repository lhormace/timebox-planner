import { Variance } from "@/lib/variance";

// The estimate is 100%. Hours beyond it are hatched, progress is a line.
export function ConsumptionBar({ variance }: { variance: Variance }) {
  const { consumedPct, progressPct } = variance;
  if (consumedPct === undefined) return null;
  const scale = Math.max(100, consumedPct);
  const at = (pct: number) => `${(pct / scale) * 100}%`;
  const description = `消化率 ${consumedPct.toFixed(1)}%、進捗率 ${
    progressPct === undefined ? "未入力" : `${Math.round(progressPct)}%`
  }`;

  return (
    <div className="relative py-1" role="img" aria-label={description} title={description}>
      <div className="relative h-3 overflow-hidden rounded bg-gray-200">
        <div
          className="absolute inset-y-0 left-0 bg-indigo-500"
          style={{ width: at(Math.min(consumedPct, 100)) }}
        />
        {consumedPct > 100 && (
          <div
            className="absolute inset-y-0 right-0"
            style={{
              left: at(100),
              backgroundImage:
                "repeating-linear-gradient(-45deg, #ef4444 0 3px, #fecaca 3px 6px)",
            }}
          />
        )}
      </div>
      {progressPct !== undefined && (
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-gray-900"
          style={{ left: at(progressPct) }}
        />
      )}
    </div>
  );
}
