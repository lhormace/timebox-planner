import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { ForecastDate, Variance } from "@/lib/variance";
import { ConsumptionBar } from "@/components/task/ConsumptionBar";
import { cn } from "@/lib/utils";

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0");
export const diffColor = (n: number) => (n > 0 ? "text-red-600" : n < 0 ? "text-emerald-600" : "");

const day = (iso: string) => format(parseISO(iso), "M月d日(E)", { locale: ja });
const percent = (n: number | undefined) => (n === undefined ? "−" : `${Math.round(n * 10) / 10}%`);

function forecastDateLabel(forecast: ForecastDate) {
  if (forecast.kind === "done") return forecast.date ? `${day(forecast.date)} 完了` : "完了";
  if (forecast.kind === "date") return day(forecast.date);
  return `あと${forecast.hours}hの配置が必要`;
}

function Item({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded bg-gray-50 px-2 py-1.5">
      <dt className="text-[10px] text-gray-500">{label}</dt>
      <dd className={cn("text-sm font-semibold text-gray-800", className)}>{value}</dd>
    </div>
  );
}

export function VarianceSummary({
  variance,
  forecastDate,
}: {
  variance: Variance;
  forecastDate?: ForecastDate;
}) {
  const { consumedDiff, gapPt, forecastDiff, unrecordedCount } = variance;
  return (
    <div className="space-y-1.5">
      <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <Item label="見積" value={`${variance.estimated}h`} />
        <Item label="消化工数（実績）" value={`${variance.actual}h`} />
        <Item label="消化率" value={percent(variance.consumedPct)} />
        <Item
          label="消化と進捗の差"
          value={gapPt === undefined ? "−" : `${signed(Math.round(gapPt * 10) / 10)}pt`}
          className={gapPt === undefined ? undefined : diffColor(gapPt)}
        />
        <Item label="完了見込み工数" value={`${variance.forecast}h`} />
        <Item
          label="見積との差"
          value={`${signed(forecastDiff)}h`}
          className={diffColor(forecastDiff)}
        />
        <Item
          label="消化分の差異"
          value={consumedDiff === undefined ? "−" : `${signed(consumedDiff)}h`}
          className={consumedDiff === undefined ? undefined : diffColor(consumedDiff)}
        />
        {forecastDate && <Item label="完了見込み日" value={forecastDateLabel(forecastDate)} />}
      </dl>
      <ConsumptionBar variance={variance} />
      {unrecordedCount > 0 && (
        <p className="text-[11px] text-amber-600">実績が未入力の日が{unrecordedCount}件あります</p>
      )}
    </div>
  );
}
