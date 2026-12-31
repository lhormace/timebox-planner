import { format, parseISO } from "date-fns";
import { usePlannerStore } from "@/store/usePlannerStore";
import { buildTrend, TrendPoint } from "@/lib/history";

const WIDTH = 560;
const HEIGHT = 130;
const PAD = { left: 40, right: 10, top: 10, bottom: 20 };
const day = (iso: string) => format(parseISO(iso), "M/d");
const round = (n: number) => Math.round(n * 10) / 10;

type Series = { label: string; color: string; dash?: string; pick: (p: TrendPoint) => number | undefined };

function Chart({ points, series, unit }: { points: TrendPoint[]; series: Series[]; unit: string }) {
  const values = points.flatMap((p) => series.map((s) => s.pick(p) ?? 0));
  const max = Math.max(1, ...values) * 1.1;
  const x = (i: number) =>
    PAD.left +
    (points.length === 1 ? 0.5 : i / (points.length - 1)) * (WIDTH - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - v / max) * (HEIGHT - PAD.top - PAD.bottom);
  const labelEvery = Math.ceil(points.length / 8);

  return (
    <figure>
      <figcaption className="flex flex-wrap gap-3 text-[11px] text-gray-600">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1">
            <svg width="18" height="6" aria-hidden>
              <line x1="0" y1="3" x2="18" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} />
            </svg>
            {s.label}（{unit}）
          </span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label={series.map((s) => s.label).join("と") + "の推移（下の表と同じ内容）"}>
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
            <text x={PAD.left - 4} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#6b7280">
              {Math.round(v)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          (points.length - 1 - i) % labelEvery === 0 ? (
            <text key={p.date} x={x(i)} y={HEIGHT - 6} textAnchor="middle" fontSize="10" fill="#6b7280">
              {day(p.date)}
            </text>
          ) : null
        )}
        {series.map((s) => {
          const dots = points.flatMap((p, i) => {
            const v = s.pick(p);
            return v === undefined ? [] : [{ x: x(i), y: y(v) }];
          });
          return (
            <g key={s.label}>
              <polyline
                points={dots.map((d) => `${d.x},${d.y}`).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeDasharray={s.dash}
              />
              {dots.map((d) => (
                <circle key={d.x} cx={d.x} cy={d.y} r="2.5" fill={s.color} />
              ))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function TrendChart({ projectId, today }: { projectId: string; today: string }) {
  const { tasks, taskHistory, settings } = usePlannerStore();
  const points = buildTrend(tasks, taskHistory, projectId, settings, today);
  if (points.length === 0) return null;
  const pct = (n: number | undefined) => (n === undefined ? "−" : `${round(n)}%`);

  return (
    <section className="space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-gray-500">推移（週ごと）</p>
      <Chart
        points={points}
        unit="%"
        series={[
          { label: "消化率", color: "#6366f1", pick: (p) => p.consumedPct },
          { label: "進捗率", color: "#0f766e", dash: "5 3", pick: (p) => p.progressPct },
        ]}
      />
      <Chart
        points={points}
        unit="h"
        series={[{ label: "完了見込み工数", color: "#b45309", pick: (p) => p.forecast }]}
      />
      <details>
        <summary className="cursor-pointer text-xs text-gray-600">表で見る</summary>
        <table className="mt-1 w-full text-xs">
          <thead className="text-gray-500">
            <tr>
              <th className="text-left font-normal">日付</th>
              <th className="text-right font-normal">消化率</th>
              <th className="text-right font-normal">進捗率</th>
              <th className="text-right font-normal">完了見込み工数</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}>
                <td>{day(p.date)}</td>
                <td className="text-right">{pct(p.consumedPct)}</td>
                <td className="text-right">{pct(p.progressPct)}</td>
                <td className="text-right">{p.forecast}h</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
