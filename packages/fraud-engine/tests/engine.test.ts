import Ajv from "ajv";
import { describe, expect, it, vi } from "vitest";
import resultSchema from "../../shared-types/analysis.schema.json";
import spec from "../../../resources/fraud-rules/english.v1.json";
import ruleSchema from "../../../resources/schemas/fraud-rules.schema.json";
import fixtures from "../../../resources/test-vectors/analysis.v1.json";
import inputSchema from "../../../resources/schemas/analysis-input.schema.json";
import {
  analyze,
  engineVersion,
  InputValidationError,
  limits,
  ruleIds,
} from "../src";

const validateResult = new Ajv({ strictRequired: false }).compile(resultSchema);
const validateInput = new Ajv().compile(inputSchema);

describe("shared specifications", () => {
  it("validates bundled rules and all indicator/action references", () => {
    const validate = new Ajv().compile(ruleSchema);
    expect(validate(spec), JSON.stringify(validate.errors)).toBe(true);
    expect(fixtures.engineVersion).toBe(engineVersion);
    expect([...ruleIds].sort()).toEqual(Object.keys(spec.indicators).sort());
    expect(spec.riskBands).toEqual([
      { maxScore: 25, category: "low" },
      { maxScore: 50, category: "moderate" },
      { maxScore: 75, category: "high" },
      { maxScore: 100, category: "very-high" },
    ]);
    for (const pattern of spec.patterns) expect(ruleIds).toContain(pattern.id);
    for (const definition of Object.values(spec.indicators))
      expect(spec.actions).toHaveProperty(definition.action);
  });
});

describe("portable synthetic analysis vectors", () => {
  it.each(fixtures.vectors)("$id", ({ input, expected }) => {
    expect(validateInput(input)).toBe(true);
    const result = analyze(input);
    expect(result.indicators.map((indicator) => indicator.id)).toEqual(
      expected.indicatorIds,
    );
    expect(result.score).toBe(expected.score);
    expect(result.category).toBe(expected.category);
    expect(validateResult(result), JSON.stringify(validateResult.errors)).toBe(
      true,
    );
    expect(result.method).toBe("rules");
    expect(result).not.toHaveProperty("modelVersion");
  });
});

describe("input security boundaries", () => {
  it.each(fixtures.invalidVectors)("$id", ({ input, errorCode }) => {
    try {
      analyze(input);
      expect.fail("Expected input rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(InputValidationError);
      expect((error as InputValidationError).code).toBe(errorCode);
    }
  });
  it.each([
    [null, "INVALID_INPUT"],
    [[], "INVALID_INPUT"],
    [{ scanType: "qr", content: "text" }, "INVALID_INPUT"],
    [{ scanType: "message", content: "" }, "INVALID_INPUT"],
    [{ scanType: "message", content: "   " }, "INVALID_INPUT"],
    [{ scanType: "message", content: 1 }, "INVALID_INPUT"],
    [
      { scanType: "message", content: "hi", rawInput: "secret" },
      "INVALID_INPUT",
    ],
    [
      { scanType: "url", content: "hi", sender: "hi@example.com" },
      "INVALID_INPUT",
    ],
    [{ scanType: "url", content: "javascript:alert(1)" }, "UNSUPPORTED_SCHEME"],
    [
      { scanType: "url", content: "data:text/html,hello" },
      "UNSUPPORTED_SCHEME",
    ],
    [{ scanType: "url", content: "file:///private" }, "UNSUPPORTED_SCHEME"],
    [{ scanType: "url", content: "https:example.com" }, "INVALID_URL"],
    [{ scanType: "url", content: "https://example..com" }, "INVALID_URL"],
    [
      { scanType: "url", content: "https://example.com/has space" },
      "INVALID_URL",
    ],
    [{ scanType: "url", content: "https://%zz.example" }, "INVALID_URL"],
    [
      { scanType: "url", content: "https://example.com\u0000/secret" },
      "INVALID_URL",
    ],
    [
      {
        scanType: "email",
        content: "hello",
        sender: "x@example.com\r\nBcc: private@example.com",
      },
      "INVALID_EMAIL",
    ],
    [
      { scanType: "email", content: "hello", sender: "x@example..com" },
      "INVALID_EMAIL",
    ],
    [
      {
        scanType: "email",
        content: "hello",
        sender: "a@example.com,b@example.com",
      },
      "INVALID_EMAIL",
    ],
    [{ scanType: "email", content: "hello", sender: 10 }, "INVALID_EMAIL"],
    [
      { scanType: "message", content: "a".repeat(limits.textCharacters + 1) },
      "INPUT_TOO_LONG",
    ],
    [
      { scanType: "url", content: "a".repeat(limits.urlCharacters + 1) },
      "INPUT_TOO_LONG",
    ],
    [
      {
        scanType: "message",
        content: "https://example.com ".repeat(limits.linksPerText + 1),
      },
      "TOO_MANY_LINKS",
    ],
    [
      {
        scanType: "job-offer",
        content: "a@example.com ".repeat(limits.mailboxesPerText + 1),
      },
      "TOO_MANY_MAILBOXES",
    ],
  ])("rejects unsupported input %#", (input, code) => {
    try {
      analyze(input);
      expect.fail("Expected input rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(InputValidationError);
      expect((error as InputValidationError).code).toBe(code);
    }
  });

  it("works without fetch and never logs or echoes sensitive content", () => {
    vi.stubGlobal("fetch", undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const secret = "SECRET_123456";
      const result = analyze({
        scanType: "email",
        sender: "PRIVATE_USER@example.com",
        content:
          "Share your OTP " +
          secret +
          ". https://example.com/?password=" +
          secret,
      });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(secret);
      expect(serialized).not.toContain("PRIVATE_USER");
      expect(result.recommendedActions.length).toBeGreaterThan(0);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("keeps submitted HTML inert and out of summaries", () => {
    const html = "<script>globalThis.COMPROMISED = true</script>";
    expect(
      JSON.stringify(analyze({ scanType: "message", content: html })),
    ).not.toContain(html);
    expect(globalThis).not.toHaveProperty("COMPROMISED");
  });

  it("generates distinct scan IDs and valid metadata", () => {
    const results = Array.from({ length: 20 }, () =>
      analyze({ scanType: "message", content: "Hello." }),
    );
    expect(new Set(results.map((result) => result.id)).size).toBe(20);
    for (const result of results)
      expect(Number.isNaN(Date.parse(result.analyzedAt))).toBe(false);
  });

  it("handles maximum-size text without truncation", () => {
    const result = analyze({
      scanType: "message",
      content: "a".repeat(limits.textCharacters - 16) + ". Share your OTP",
    });
    expect(result.indicators.map((indicator) => indicator.id)).toContain(
      "text-otp-request",
    );
  });
  it("handles long recruitment text without treating it as a mailbox", () => {
    expect(
      analyze({
        scanType: "job-offer",
        content: "a".repeat(limits.textCharacters),
      }).score,
    ).toBe(0);
  });
});

describe("scoring configuration", () => {
  it.each([0, 25, 26, 50, 51, 75, 76, 100])(
    "respects category boundaries at %i",
    (weight) => {
      const result = analyze(
        { scanType: "url", content: "http://example.com" },
        { weights: { "url-http": weight } },
      );
      expect(result.score).toBe(weight);
      expect(validateResult(result)).toBe(true);
      expect(result.indicators[0]?.weight).toBe(weight);
    },
  );
  it.each([
    null,
    { unknown: 20 },
    { "url-http": -1 },
    { "url-http": 101 },
    { "url-http": 1.5 },
    { "url-http": NaN },
    { "url-http": "20" },
  ])("rejects invalid weight configuration %#", (weights) => {
    expect(() =>
      analyze({ scanType: "url", content: "http://example.com" }, {
        weights,
      } as never),
    ).toThrow(InputValidationError);
  });
  it("keeps override state isolated between calls", () => {
    expect(
      analyze(
        { scanType: "url", content: "http://example.com" },
        { weights: { "url-http": 80 } },
      ).score,
    ).toBe(80);
    expect(
      analyze({ scanType: "url", content: "http://example.com" }).score,
    ).toBe(5);
  });
});
