import { z } from "zod";
import { ruleIds } from "@scamshield/fraud-engine";
import { scanTypes, type AnalysisResult } from "@scamshield/shared-types";
import ruleSpecification from "../../../resources/fraud-rules/english.v1.json";

export const historyKey = "scamshield-history-v1";
export const maxHistory = 200;
export const maxImportBytes = 256 * 1024;
export const summarySchema = z
  .strictObject({
    id: z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u),
    scanType: z.enum(scanTypes),
    score: z.number().int().min(0).max(100),
    category: z.enum(["low", "moderate", "high", "very-high"]),
    indicatorIds: z.array(z.enum(ruleIds)).max(ruleIds.length),
    analyzedAt: z.iso.datetime(),
    engineVersion: z
      .string()
      .max(32)
      .regex(/^\d+\.\d+\.\d+$/u),
    method: z.enum(["rules", "hybrid"]),
    rulePackVersion: z
      .string()
      .max(32)
      .regex(/^\d+\.\d+\.\d+$/u)
      .optional(),
    modelVersion: z
      .string()
      .max(32)
      .regex(/^\d+\.\d+\.\d+$/u)
      .optional(),
  })
  .refine(
    (record) =>
      record.method === "hybrid"
        ? record.modelVersion !== undefined
        : record.modelVersion === undefined,
    "Model version must agree with analysis method.",
  )
  .refine(
    (record) =>
      record.category ===
      ruleSpecification.riskBands.find((band) => record.score <= band.maxScore)
        ?.category,
    "Score and category must agree.",
  )
  .refine(
    (record) =>
      new Set(record.indicatorIds).size === record.indicatorIds.length,
    "Indicators must be unique.",
  );
export type ScanSummary = z.infer<typeof summarySchema>;
export interface HistoryState {
  version: 1;
  enabled: boolean;
  retentionDays: 7 | 30 | 90;
  scans: ScanSummary[];
}
const stateSchema = z.strictObject({
  version: z.literal(1),
  enabled: z.boolean(),
  retentionDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  scans: z.array(summarySchema).max(maxHistory),
});
const exportSchema = z.strictObject({
  version: z.literal(1),
  scans: z.array(summarySchema).max(maxHistory),
});
export function defaultHistory(): HistoryState {
  return { version: 1, enabled: false, retentionDays: 30, scans: [] };
}
export function pruneHistory(
  scans: ScanSummary[],
  days: number,
  now = Date.now(),
): ScanSummary[] {
  return scans
    .filter((scan) => Date.parse(scan.analyzedAt) >= now - days * 86400000)
    .sort((a, b) => Date.parse(b.analyzedAt) - Date.parse(a.analyzedAt))
    .slice(0, maxHistory);
}
function checkRecords(scans: ScanSummary[], now: number) {
  if (
    new Set(scans.map((scan) => scan.id)).size !== scans.length ||
    scans.some((scan) => Date.parse(scan.analyzedAt) > now + 300000)
  ) {
    throw new Error("History contains duplicate IDs or future timestamps.");
  }
}
export function decodeState(
  raw: string | null,
  now = Date.now(),
): HistoryState {
  if (raw === null) return defaultHistory();
  if (raw.length > maxImportBytes)
    throw new Error("Saved history exceeds its size limit.");
  const state = stateSchema.parse(JSON.parse(raw));
  checkRecords(state.scans, now);
  return {
    ...state,
    scans: pruneHistory(state.scans, state.retentionDays, now),
  };
}
export function decodeImport(raw: string, now = Date.now()): ScanSummary[] {
  if (new TextEncoder().encode(raw).byteLength > maxImportBytes)
    throw new Error("Import files must be at most 256 KB.");
  const data = exportSchema.parse(JSON.parse(raw));
  checkRecords(data.scans, now);
  return data.scans;
}
export function toSummary(result: AnalysisResult): ScanSummary {
  return summarySchema.parse({
    id: result.id,
    scanType: result.scanType,
    score: result.score,
    category: result.category,
    indicatorIds: result.indicators.map((indicator) => indicator.id),
    analyzedAt: result.analyzedAt,
    engineVersion: result.engineVersion,
    method: result.method,
    ...(result.rulePackVersion
      ? { rulePackVersion: result.rulePackVersion }
      : {}),
    ...(result.modelVersion ? { modelVersion: result.modelVersion } : {}),
  });
}
export function mergeHistory(
  existing: ScanSummary[],
  incoming: ScanSummary[],
  days: number,
  now = Date.now(),
): ScanSummary[] {
  const byId = new Map(existing.map((scan) => [scan.id, scan]));
  for (const scan of incoming) if (!byId.has(scan.id)) byId.set(scan.id, scan);
  return pruneHistory([...byId.values()], days, now);
}
export function exportJson(scans: ScanSummary[]): string {
  return JSON.stringify({ version: 1, scans }, null, 2);
}
export function exportCsv(scans: ScanSummary[]): string {
  const rows = [
    [
      "id",
      "scanType",
      "score",
      "category",
      "analyzedAt",
      "engineVersion",
      "method",
      "indicatorIds",
      "modelVersion",
      "rulePackVersion",
    ],
    ...scans.map((scan) => [
      scan.id,
      scan.scanType,
      scan.score,
      scan.category,
      scan.analyzedAt,
      scan.engineVersion,
      scan.method,
      scan.indicatorIds.join(" "),
      scan.modelVersion ?? "",
      scan.rulePackVersion ?? "",
    ]),
  ];
  return rows
    .map((row) =>
      row
        .map((value) => '"' + String(value).replace(/"/gu, '""') + '"')
        .join(","),
    )
    .join("\r\n");
}
export function download(data: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
