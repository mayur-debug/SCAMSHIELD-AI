import { describe, expect, it } from "vitest";
import { analyze } from "@scamshield/fraud-engine";
import vectors from "../../../resources/test-vectors/analysis.v1.json";
import {
  decodeImport,
  decodeState,
  defaults,
  exportCsv,
  exportJson,
  maxImportBytes,
  merge,
  shouldWarn,
  toSummary,
  type ExtensionState,
} from "./policy";
import { requestSchema, trustedSender } from "./protocol";
import { Repository } from "./repository";
import { currentTabUrl, scanUrl } from "./url-input";

const now = Date.parse("2026-12-12T12:00:00Z");
function summary(ageDays = 0) {
  return {
    ...toSummary(
      analyze({
        scanType: "url",
        content: "http://example.com?password=secret",
      }),
    ),
    analyzedAt: new Date(now - ageDays * 86400000).toISOString(),
  };
}
function memory(initial: unknown = undefined) {
  let value = initial;
  let fail = false;
  let writes = 0;
  const repository = new Repository(
    {
      async read() {
        return structuredClone(value);
      },
      async write(next) {
        if (fail) throw new Error("quota");
        value = structuredClone(next);
        writes++;
      },
    },
    () => now,
  );
  return {
    repository,
    value: () => value as ExtensionState,
    writes: () => writes,
    fail: () => {
      fail = true;
    },
  };
}
describe("extension URL scanner", () => {
  for (const vector of vectors.vectors.filter(
    (v) => v.input.scanType === "url",
  )) {
    it(`matches portable URL fixture ${vector.id}`, () => {
      const result = scanUrl(vector.input.content);
      expect(result.score).toBe(vector.expected.score);
      expect(result.category).toBe(vector.expected.category);
      expect(result.indicators.map((i) => i.id)).toEqual(
        vector.expected.indicatorIds,
      );
      expect(result.method).toBe("rules");
    });
  }
  it.each([
    "chrome://settings",
    "edge://settings",
    "about:blank",
    "file:///private",
    "javascript:alert(1)",
    "data:text/plain,secret",
    undefined,
  ])("rejects protected current-tab address %s", (url) => {
    expect(() => currentTabUrl(url)).toThrow();
  });
  it("bounds URL input and never includes it in results", () => {
    const url = "https://example.com?token=private-marker";
    expect(currentTabUrl(url)).toBe(url);
    expect(JSON.stringify(scanUrl(url))).not.toContain("private-marker");
    expect(() => scanUrl("https://example.com/" + "x".repeat(8192))).toThrow();
    expect(() => scanUrl("javascript:alert(1)")).toThrow();
  });
  it("warns only at the chosen threshold and when enabled", () => {
    for (const warningThreshold of [26, 51, 76] as const) {
      const p = { ...defaults().preferences, warningThreshold };
      expect(shouldWarn(warningThreshold - 1, p)).toBe(false);
      expect(shouldWarn(warningThreshold, p)).toBe(true);
      expect(shouldWarn(100, { ...p, warningEnabled: false })).toBe(false);
    }
  });
});
describe("summary boundaries", () => {
  it("round-trips portable JSON and emits only summary CSV", () => {
    const record = summary();
    expect(decodeImport(exportJson([record]), now)).toEqual([record]);
    expect(exportCsv([record])).toContain('"indicatorIds"');
    expect(exportJson([record]) + exportCsv([record])).not.toMatch(
      /secret|password=|https?:\/\//u,
    );
  });
  it.each(["url", "content", "title", "explanations", "modelAssessment"])(
    "rejects extra private field %s",
    (field) => {
      expect(() =>
        decodeImport(
          JSON.stringify({
            version: 1,
            scans: [{ ...summary(), [field]: "private" }],
          }),
          now,
        ),
      ).toThrow();
    },
  );
  it("rejects malformed, oversized and future records", () => {
    const record = summary();
    for (const data of [
      { version: 2, scans: [] },
      { version: 1, scans: [record, record] },
      {
        version: 1,
        scans: [{ ...record, analyzedAt: "2099-01-01T00:00:00Z" }],
      },
      { version: 1, scans: [{ ...record, score: 100, category: "low" }] },
      { version: 1, scans: [{ ...record, indicatorIds: ["unknown"] }] },
      { version: 1, scans: [{ ...record, method: "hybrid" }] },
      { version: 1, scans: [{ ...record, modelVersion: "1.0.0" }] },
      { version: 1, scans: Array.from({ length: 201 }, () => summary()) },
      { version: 1, scans: [], content: "raw" },
    ])
      expect(() => decodeImport(JSON.stringify(data), now)).toThrow();
    expect(() => decodeImport(" ".repeat(maxImportBytes + 1), now)).toThrow();
    expect(() => decodeImport("é".repeat(maxImportBytes), now)).toThrow();
    expect(() => decodeImport("{", now)).toThrow();
  });
  it("accepts hybrid summaries from other apps but no model signal", () => {
    const s = {
      ...summary(),
      scanType: "message",
      method: "hybrid",
      modelVersion: "1.0.0",
    };
    expect(
      decodeImport(JSON.stringify({ version: 1, scans: [s] }), now),
    ).toEqual([s]);
  });
  it("expires, deduplicates and caps merged summaries", () => {
    const s = summary();
    const scans = merge(
      [s],
      [{ ...s, engineVersion: "9.0.0" }, summary(31)],
      30,
      now,
    );
    expect(scans).toEqual([s]);
    expect(
      merge(
        [],
        Array.from({ length: 210 }, () => summary()),
        30,
        now,
      ),
    ).toHaveLength(200);
    const state = {
      ...defaults(),
      preferences: { ...defaults().preferences, historyEnabled: true },
      scans: [summary(31), summary()],
    };
    expect(decodeState(state, now).scans).toHaveLength(1);
    expect(() =>
      decodeState({ ...state, preferences: defaults().preferences }, now),
    ).toThrow();
  });
});
describe("serialized local repository", () => {
  it("starts off and refuses to save without consent", async () => {
    const m = memory();
    expect(await m.repository.handle({ type: "get" })).toEqual({
      ok: true,
      state: defaults(),
    });
    await m.repository.handle({ type: "save", summary: summary() });
    expect(m.value().scans).toEqual([]);
    expect(
      (
        await m.repository.handle({
          type: "import",
          text: exportJson([summary()]),
        })
      ).ok,
    ).toBe(false);
  });
  it("preserves simultaneous preference patches and summary saves", async () => {
    const m = memory();
    await m.repository.handle({
      type: "preferences",
      patch: { historyEnabled: true },
    });
    const records = Array.from({ length: 12 }, () => summary());
    const responses = await Promise.all([
      ...records.map((s) => m.repository.handle({ type: "save", summary: s })),
      m.repository.handle({ type: "preferences", patch: { theme: "dark" } }),
      m.repository.handle({
        type: "preferences",
        patch: { warningThreshold: 76 },
      }),
    ]);
    expect(responses.every((r) => r.ok)).toBe(true);
    expect(m.value().scans).toHaveLength(12);
    expect(m.value().preferences).toMatchObject({
      theme: "dark",
      warningThreshold: 76,
    });
    expect(JSON.stringify(m.value())).not.toContain("secret");
  });
  it("revoking consent erases summaries and wins against later saves", async () => {
    const m = memory();
    await m.repository.handle({
      type: "preferences",
      patch: { historyEnabled: true },
    });
    await Promise.all([
      m.repository.handle({ type: "save", summary: summary() }),
      m.repository.handle({
        type: "preferences",
        patch: { historyEnabled: false },
      }),
      m.repository.handle({ type: "save", summary: summary() }),
    ]);
    expect(m.value()).toEqual(defaults());
  });
  it("persists retention cleanup and deletes individual summaries", async () => {
    const state = defaults();
    state.preferences.historyEnabled = true;
    const keep = summary();
    state.scans = [summary(31), keep];
    const m = memory(state);
    await m.repository.handle({ type: "get" });
    expect(m.value().scans).toEqual([keep]);
    expect(m.writes()).toBe(1);
    await m.repository.handle({ type: "delete", id: keep.id });
    expect(m.value().scans).toEqual([]);
  });
  it("fails closed on corrupt storage and allows explicit reset", async () => {
    const m = memory({ ...defaults(), content: "raw" });
    expect((await m.repository.handle({ type: "get" })).ok).toBe(false);
    expect(m.writes()).toBe(0);
    expect((await m.repository.handle({ type: "reset" })).ok).toBe(true);
    expect(m.value()).toEqual(defaults());
  });
  it("does not confirm writes on quota failure and its queue recovers", async () => {
    const m = memory(defaults());
    m.fail();
    expect(
      (
        await m.repository.handle({
          type: "preferences",
          patch: { historyEnabled: true },
        })
      ).ok,
    ).toBe(false);
    expect(m.value()).toEqual(defaults());
    expect((await m.repository.handle({ type: "get" })).ok).toBe(true);
  });
  it("reads reordered Chrome storage keys without writing", async () => {
    const state = defaults();
    const { theme, ...rest } = state.preferences;
    const m = memory({
      scans: [],
      preferences: { theme, ...rest },
      version: 1,
    });
    m.fail();
    expect((await m.repository.handle({ type: "get" })).ok).toBe(true);
    expect(m.writes()).toBe(0);
  });
  it("rejects malicious messages before they reach storage", async () => {
    const m = memory();
    for (const raw of [
      null,
      {},
      { type: "get", url: "raw" },
      { type: "preferences", patch: { retentionDays: 1 } },
      { type: "save", summary: { ...summary(), content: "raw" } },
    ])
      expect((await m.repository.handle(raw)).ok).toBe(false);
    expect(m.writes()).toBe(0);
    expect(
      requestSchema.safeParse({
        type: "import",
        text: "x".repeat(maxImportBytes + 1),
      }).success,
    ).toBe(false);
    expect(
      trustedSender("abc", "chrome-extension://abc/popup.html", "abc"),
    ).toBe(true);
    for (const url of [
      "https://example.com",
      "chrome-extension://abc/popup.html?raw",
      "chrome-extension://abc/other.html",
      undefined,
    ])
      expect(trustedSender("abc", url, "abc")).toBe(false);
    expect(
      trustedSender("other", "chrome-extension://abc/popup.html", "abc"),
    ).toBe(false);
  });
});
