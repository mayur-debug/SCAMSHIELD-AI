import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import schema from "./analysis.schema.json";
import { scanTypes, type AnalysisResult } from "./src";

const validate = new Ajv({ strictRequired: false }).compile(schema);
const summary: AnalysisResult = {
  id: "00000000-0000-4000-8000-000000000001",
  scanType: "url",
  score: 0,
  category: "low",
  indicators: [],
  recommendedActions: [],
  analyzedAt: "2026-12-09T00:00:00.000Z",
  engineVersion: "1.0.0",
  method: "rules",
  limitations: ["Low risk does not guarantee safety."],
};
describe("analysis summary contract", () => {
  it("keeps scan types aligned", () => {
    expect(schema.properties.scanType.enum).toEqual([...scanTypes]);
  });
  it.each([
    [0, "low"],
    [25, "low"],
    [26, "moderate"],
    [50, "moderate"],
    [51, "high"],
    [75, "high"],
    [76, "very-high"],
    [100, "very-high"],
  ])("accepts score %i as %s", (score, category) => {
    expect(validate({ ...summary, score, category })).toBe(true);
  });
  it.each([
    { score: -1 },
    { score: 101 },
    { score: 25.5 },
    { category: "high" },
    { rawInput: "private" },
    { limitations: [] },
    { method: "hybrid" },
    { modelVersion: "1" },
  ])("rejects invalid summary changes %j", (changes) => {
    expect(validate({ ...summary, ...changes })).toBe(false);
  });
  it("accepts a hybrid result with a model version", () => {
    expect(validate({ ...summary, method: "hybrid", modelVersion: "1" })).toBe(
      true,
    );
  });
});
