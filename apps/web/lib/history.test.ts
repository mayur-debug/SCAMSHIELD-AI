import { describe, expect, it } from "vitest";
import { analyze, ruleIds } from "@scamshield/fraud-engine";
import {
  defaultHistory,
  decodeState,
  decodeImport,
  toSummary,
  exportJson,
  exportCsv,
  mergeHistory,
  pruneHistory,
  maxImportBytes,
} from "./history";

const result = analyze({
  scanType: "message",
  content: "Share your OTP PRIVATE_SECRET.",
});
const summary = toSummary(result);
describe("private summary storage", () => {
  it("round-trips a full history with every known indicator", () => {
    const scans = Array.from({ length: 200 }, () => ({
      ...summary,
      id: crypto.randomUUID(),
      indicatorIds: [...ruleIds],
      engineVersion: "1234567890.1234567890.1234567890",
    }));
    expect(decodeImport(exportJson(scans))).toEqual(scans);
  });
  it("defaults to disabled saving", () => {
    expect(decodeState(null)).toEqual(defaultHistory());
    expect(defaultHistory().enabled).toBe(false);
  });
  it("round-trips minimal hybrid metadata and rejects invalid combinations", () => {
    const hybrid = toSummary({
      ...result,
      method: "hybrid",
      modelVersion: "0.5.0",
      modelAssessment: {
        task: "sms-spam",
        signal: 0.8,
        threshold: 0.45,
        positive: true,
      },
    });
    const json = exportJson([hybrid]);
    expect(decodeImport(json)).toEqual([hybrid]);
    expect(json).not.toContain("modelAssessment");
    expect(json).not.toContain("PRIVATE_SECRET");
    expect(() =>
      decodeImport(exportJson([{ ...hybrid, method: "rules" }])),
    ).toThrow();
    expect(() =>
      decodeImport(
        JSON.stringify({
          version: 1,
          scans: [{ ...hybrid, modelVersion: "=HYPERLINK()" }],
        }),
      ),
    ).toThrow();
  });
  it("keeps submissions and free-text explanations out of exports", () => {
    const json = exportJson([summary]);
    expect(json).not.toContain("PRIVATE_SECRET");
    expect(json).not.toContain("explanation");
    expect(json).not.toContain("recommendedActions");
    expect(decodeImport(json)).toEqual([summary]);
    expect(exportCsv([summary])).toContain('"indicatorIds"');
    expect(exportCsv([summary])).not.toContain("PRIVATE_SECRET");
  });
  it.each([
    { score: 101 },
    { category: "low" },
    { indicatorIds: ["unverified-domain"] },
    { rawContent: "private" },
    { engineVersion: "=FORMULA()" },
    { method: "hybrid" },
    { indicatorIds: ["text-otp-request", "text-otp-request"] },
    { analyzedAt: "not-a-date" },
    { analyzedAt: new Date(Date.now() + 3600000).toISOString() },
  ])("rejects malformed or privacy-expanding import %#", (changes) => {
    expect(() =>
      decodeImport(
        JSON.stringify({ version: 1, scans: [{ ...summary, ...changes }] }),
      ),
    ).toThrow();
  });
  it("rejects duplicate IDs and oversized imports", () => {
    expect(() => decodeImport(exportJson([summary, summary]))).toThrow();
    expect(() => decodeImport(" ".repeat(maxImportBytes + 1))).toThrow();
  });
  it("prunes expired summaries and preserves boundary dates", () => {
    const now = Date.now();
    const cutoff = new Date(now - 7 * 86400000).toISOString();
    const fresh = { ...summary, analyzedAt: cutoff };
    const expired = {
      ...summary,
      id: crypto.randomUUID(),
      analyzedAt: new Date(now - 8 * 86400000).toISOString(),
    };
    expect(pruneHistory([fresh, expired], 7, now)).toEqual([fresh]);
    expect(
      decodeState(
        JSON.stringify({
          ...defaultHistory(),
          enabled: true,
          retentionDays: 7,
          scans: [expired],
        }),
        now,
      ).scans,
    ).toEqual([]);
  });
  it("preserves existing IDs, orders summaries and enforces the cap", () => {
    const now = Date.now();
    const incoming = Array.from({ length: 201 }, (_, index) => ({
      ...summary,
      id: crypto.randomUUID(),
      analyzedAt: new Date(now - index * 1000).toISOString(),
    }));
    const merged = mergeHistory(
      [summary],
      [{ ...summary, score: 100, category: "very-high" }, ...incoming],
      30,
      now,
    );
    expect(merged).toHaveLength(200);
    expect(merged.find((scan) => scan.id === summary.id)?.score).toBe(
      summary.score,
    );
    expect(Date.parse(merged[0]?.analyzedAt ?? "")).toBeGreaterThanOrEqual(
      Date.parse(merged.at(-1)?.analyzedAt ?? ""),
    );
  });
});
