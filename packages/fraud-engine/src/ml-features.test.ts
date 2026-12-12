import { describe, expect, it } from "vitest";
import fixtures from "../../../resources/test-vectors/ml.v1.json";
import {
  analyze,
  attachModelAssessment,
  extractModelFeatures,
  modelTaskFor,
} from "./index";
import type { ModelTask } from "@scamshield/shared-types";

describe("portable model features and summary privacy", () => {
  it.each(fixtures.vectors)(
    "matches Python numeric inputs for $id",
    (fixture) => {
      const values = extractModelFeatures(
        fixture.task as ModelTask,
        fixture.content,
      );
      const expected = new Float32Array(values.length);
      fixture.nonzeroFeatures.forEach(([index, value]) => {
        expected[index!] = value!;
      });
      expect(
        Math.max(
          ...values.map((value, index) => Math.abs(value - expected[index]!)),
        ),
      ).toBeLessThanOrEqual(fixtures.featureTolerance);
    },
  );
  it("bounds text, UTF-16 URL length and token processing", () => {
    expect(() =>
      extractModelFeatures("url-phishing", "😀".repeat(4097)),
    ).toThrow();
    expect(() => extractModelFeatures("sms-spam", "x ".repeat(4097))).toThrow();
    expect(() => extractModelFeatures("sms-spam", " ")).toThrow();
    expect(modelTaskFor("email")).toBeNull();
    expect(modelTaskFor("job-offer")).toBeNull();
  });
  it("preserves the rule score and excludes private content from hybrid results", () => {
    const base = analyze({
      scanType: "message",
      content: "Share your OTP PRIVATE_SENTINEL",
    });
    const result = attachModelAssessment(
      base,
      { task: "sms-spam", signal: 0.8, threshold: 0.45, positive: true },
      "0.5.0",
    );
    expect(result.score).toBe(base.score);
    expect(result.indicators).toEqual(base.indicators);
    expect(result.method).toBe("hybrid");
    expect(JSON.stringify(result)).not.toContain("PRIVATE_SENTINEL");
    const extendedPrediction = {
      task: "sms-spam" as const,
      signal: 0.8,
      threshold: 0.45,
      positive: true,
      rawContent: "PRIVATE_MODEL_SENTINEL",
    };
    expect(
      JSON.stringify(attachModelAssessment(base, extendedPrediction, "0.5.0")),
    ).not.toContain("PRIVATE_MODEL_SENTINEL");
    expect(result.limitations).not.toContain(
      "Rule-based analysis only. No machine-learning model was used.",
    );
    expect(() =>
      attachModelAssessment(
        base,
        { task: "sms-spam", signal: NaN, threshold: 0.45, positive: false },
        "0.5.0",
      ),
    ).toThrow();
  });
});
