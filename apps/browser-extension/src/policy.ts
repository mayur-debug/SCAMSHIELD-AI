import { z } from "zod";
import { ruleIds } from "@scamshield/fraud-engine";
import { scanTypes, type AnalysisResult } from "@scamshield/shared-types";
import rules from "../../../resources/fraud-rules/english.v1.json";

// Never probe or use dynamic code generation under the extension's strict CSP.
z.config({ jitless: true });

export const storageKey = "scamshield-extension-v1";
export const maxImportBytes = 256 * 1024;
export const maxHistory = 200;
const version = z
  .string()
  .max(32)
  .regex(/^\d+\.\d+\.\d+$/u);
export const summarySchema = z
  .strictObject({
    id: z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u),
    scanType: z.enum(scanTypes),
    score: z.number().int().min(0).max(100),
    category: z.enum(["low", "moderate", "high", "very-high"]),
    indicatorIds: z.array(z.enum(ruleIds)).max(ruleIds.length),
    analyzedAt: z.iso.datetime(),
    engineVersion: version,
    method: z.enum(["rules", "hybrid"]),
    rulePackVersion: version.optional(),
    modelVersion: version.optional(),
  })
  .refine((s) => (s.method === "hybrid") === (s.modelVersion !== undefined))
  .refine(
    (s) =>
      s.category ===
      rules.riskBands.find((b) => s.score <= b.maxScore)?.category,
  )
  .refine((s) => new Set(s.indicatorIds).size === s.indicatorIds.length);
export type ScanSummary = z.infer<typeof summarySchema>;

export const preferencesSchema = z.strictObject({
  historyEnabled: z.boolean(),
  retentionDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  warningEnabled: z.boolean(),
  warningThreshold: z.union([z.literal(26), z.literal(51), z.literal(76)]),
  theme: z.enum(["system", "light", "dark"]),
  language: z.enum(["en", "hi", "gu"]).optional(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
const summariesSchema = z.array(summarySchema).max(maxHistory);
const stateSchema = z.strictObject({
  version: z.literal(1),
  preferences: preferencesSchema,
  scans: summariesSchema,
});
export type ExtensionState = z.infer<typeof stateSchema>;
const importSchema = z.strictObject({
  version: z.literal(1),
  scans: summariesSchema,
});

export function defaults(): ExtensionState {
  return {
    version: 1,
    preferences: {
      historyEnabled: false,
      retentionDays: 30,
      warningEnabled: true,
      warningThreshold: 51,
      theme: "system",
      language: "en",
    },
    scans: [],
  };
}
function bounded(value: unknown) {
  if (
    new TextEncoder().encode(JSON.stringify(value)).byteLength > maxImportBytes
  )
    throw new Error("Data exceeds the 256 KB limit.");
}
function checkRecords(scans: ScanSummary[], now: number) {
  if (
    new Set(scans.map((s) => s.id)).size !== scans.length ||
    scans.some((s) => Date.parse(s.analyzedAt) > now + 300_000)
  )
    throw new Error("Invalid summary IDs or timestamps.");
}
export function prune(scans: ScanSummary[], days: number, now = Date.now()) {
  return scans
    .filter((s) => Date.parse(s.analyzedAt) >= now - days * 86400000)
    .sort((a, b) => Date.parse(b.analyzedAt) - Date.parse(a.analyzedAt))
    .slice(0, maxHistory);
}
export function decodeState(raw: unknown, now = Date.now()): ExtensionState {
  if (raw === undefined) return defaults();
  bounded(raw);
  const state = stateSchema.parse(raw);
  checkRecords(state.scans, now);
  if (!state.preferences.historyEnabled && state.scans.length)
    throw new Error("History exists without consent.");
  return {
    ...state,
    scans: prune(state.scans, state.preferences.retentionDays, now),
  };
}
export function decodeImport(raw: string, now = Date.now()): ScanSummary[] {
  if (
    raw.length > maxImportBytes ||
    new TextEncoder().encode(raw).byteLength > maxImportBytes
  )
    throw new Error("Import files must be at most 256 KB.");
  const data = importSchema.parse(JSON.parse(raw));
  checkRecords(data.scans, now);
  return data.scans;
}
export function toSummary(result: AnalysisResult): ScanSummary {
  return summarySchema.parse({
    id: result.id,
    scanType: result.scanType,
    score: result.score,
    category: result.category,
    indicatorIds: result.indicators.map((i) => i.id),
    analyzedAt: result.analyzedAt,
    engineVersion: result.engineVersion,
    method: result.method,
    ...(result.rulePackVersion
      ? { rulePackVersion: result.rulePackVersion }
      : {}),
    ...(result.modelVersion ? { modelVersion: result.modelVersion } : {}),
  });
}
export function merge(
  existing: ScanSummary[],
  incoming: ScanSummary[],
  days: number,
  now = Date.now(),
) {
  const byId = new Map(existing.map((s) => [s.id, s]));
  for (const scan of incoming) if (!byId.has(scan.id)) byId.set(scan.id, scan);
  return prune([...byId.values()], days, now);
}
export function exportJson(scans: ScanSummary[]) {
  return JSON.stringify({ version: 1, scans }, null, 2);
}
export function exportCsv(scans: ScanSummary[]) {
  return [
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
    ...scans.map((s) => [
      s.id,
      s.scanType,
      s.score,
      s.category,
      s.analyzedAt,
      s.engineVersion,
      s.method,
      s.indicatorIds.join(" "),
      s.modelVersion ?? "",
      s.rulePackVersion ?? "",
    ]),
  ]
    .map((row) =>
      row.map((v) => '"' + String(v).replace(/"/gu, '""') + '"').join(","),
    )
    .join("\r\n");
}
export function shouldWarn(score: number, p: Preferences) {
  return p.warningEnabled && score >= p.warningThreshold;
}
