import { normalizePlannerData, PlannerData } from "@/lib/normalize";

export type { PlannerData };

export const SCHEMA_VERSION = 5;

export type ExportedFile = PlannerData & {
  schemaVersion: typeof SCHEMA_VERSION;
  exportedAt: string;
  amountsOmitted?: true; // saved by someone who isn't allowed to see them
};

export function buildExport(data: PlannerData, amountsOmitted = false): ExportedFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    ...(amountsOmitted && { amountsOmitted: true as const }),
    ...data,
  };
}

// For a file that parseImport accepted.
export const omitsAmounts = (json: string) => JSON.parse(json).amountsOmitted === true;

export function exportFileName(): string {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return `timebox-planner-${stamp}.json`;
}

export function parseImport(json: string): PlannerData {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("JSONとして読み込めませんでした");
  }
  if (!data || typeof data !== "object") {
    throw new Error("ファイルの形式が不正です");
  }
  const version = (data as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version === "number" && version > SCHEMA_VERSION) {
    throw new Error("新しい版で作られたファイルです。このバージョンでは読み込めません");
  }
  const result = normalizePlannerData(data);
  if (!result.ok) throw new Error(result.message);
  return result.value;
}
