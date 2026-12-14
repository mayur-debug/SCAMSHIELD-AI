import { describe, expect, it } from "vitest";
import Ajv from "ajv";
import envelopeSchema from "../../../resources/schemas/signed-rule-file.v1.schema.json";
import { generateKeyPairSync, createHash, sign } from "node:crypto";
import {
  analyze,
  bundledRulePack,
  guidance,
  guidanceTopics,
  languages,
  guidanceContent,
  suggestedTopic,
  engineVersion,
} from "./index";
import {
  acceptRelease,
  activeRulePack,
  initialUpdateState,
  maxRuleFileBytes,
  parseRulePack,
  parseUpdateState,
  signatureDomain,
  verifyRuleFile,
} from "./rule-updates";
import vectors from "../../../resources/test-vectors/multilingual.v1.json";
import sample from "../../../resources/test-vectors/signed-rules.v1.json";
import trust from "../../../resources/updates/trusted-keys.v1.json";
import {
  decodeImport,
  exportJson,
  toSummary,
} from "../../../apps/web/lib/history";
import { decodeImport as extensionImport } from "../../../apps/browser-extension/src/policy";

const now = Date.parse("2026-12-15T12:00:00Z");
const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const keys = [
  {
    id: "test",
    spki: pair.publicKey
      .export({ type: "spki", format: "der" })
      .toString("base64"),
  },
];
function release() {
  return {
    format: 1,
    engineVersion,
    sequence: 1,
    issuedAt: "2026-12-14T00:00:00Z",
    expiresAt: "2027-05-01T00:00:00Z",
    pack: {
      ...structuredClone(bundledRulePack),
      version: "1.0.1",
      weights: { "url-http": 6 },
    },
  };
}
function envelope(payload: unknown) {
  const bytes = Buffer.from(JSON.stringify(payload));
  return {
    format: 1,
    keyId: "test",
    payload: bytes.toString("base64"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
    signature: sign(
      "sha256",
      Buffer.concat([Buffer.from(signatureDomain), bytes]),
      { key: pair.privateKey, dsaEncoding: "ieee-p1363" },
    ).toString("base64"),
  };
}
describe("Hindi/Gujarati functional rules", () => {
  it.each(vectors.vectors)("$id", (v) => {
    const result = analyze({ scanType: v.scanType, content: v.content });
    expect(result.indicators.map((i) => i.id)).toEqual(v.ids);
    expect(result.score).toBe(v.score);
    expect(result.rulePackVersion).toBe("1.0.0");
    expect(JSON.stringify(result)).not.toContain(v.content);
  });
  it("rejects excessive multilingual processing without returning a partial low score", () => {
    const pack = structuredClone(bundledRulePack);
    pack.languages.hi.patterns = Array.from({ length: 32 }, () =>
      structuredClone(bundledRulePack.languages.hi.patterns[0]!),
    );
    expect(() =>
      analyze(
        { scanType: "message", content: "ओटीपी ".repeat(3000) },
        { rulePack: pack },
      ),
    ).toThrow();
  });
  it("serves bounded fixed guidance in every language and topic", () => {
    for (const language of languages)
      for (const topic of guidanceTopics) {
        const card = guidance(language, topic);
        for (const text of [
          card.title,
          card.why,
          card.verify,
          card.protect,
          card.report,
          card.disclaimer,
        ])
          expect(text.length).toBeGreaterThan(5);
        expect(guidanceContent(language).name).toBeTruthy();
      }
    expect(
      suggestedTopic(analyze({ scanType: "message", content: "ओटीपी भेजें" })),
    ).toBe("credentials");
  });
  it("preserves rule-pack provenance in strict portable summary JSON/CSV", () => {
    const record = toSummary(
      analyze({ scanType: "message", content: "ओटीपी भेजें" }),
    );
    const json = exportJson([record]);
    expect(decodeImport(json)[0]?.rulePackVersion).toBe("1.0.0");
    expect(extensionImport(json)[0]?.rulePackVersion).toBe("1.0.0");
    expect(json).not.toContain("ओटीपी");
  });
});
describe("signed rule updates", () => {
  it("rejects excessive JSON nesting before invoking the parser", async () => {
    const nested = "[".repeat(1000) + "0" + "]".repeat(1000);
    await expect(verifyRuleFile(nested, keys, now)).rejects.toThrow();
    await expect(
      verifyRuleFile(
        JSON.stringify(envelope({ ...release(), nested: JSON.parse(nested) })),
        keys,
        now,
      ),
    ).rejects.toThrow();
  });
  it("matches the shared signed-envelope JSON schema", () => {
    const validate = new Ajv().compile(envelopeSchema);
    expect(validate(sample), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...sample, content: "raw" })).toBe(false);
  });
  it("verifies the portable signature using the bundled public key", async () => {
    const verified = await verifyRuleFile(
      JSON.stringify(sample),
      trust.keys,
      now,
    );
    expect(verified.release.pack.weights["url-http"]).toBe(6);
    expect(
      analyze(
        { scanType: "url", content: "http://example.com" },
        { rulePack: verified.release.pack },
      ).score,
    ).toBe(6);
  });
  it("activates a release and restores bundled rules without resetting the watermark", async () => {
    const verified = await verifyRuleFile(
      JSON.stringify(envelope(release())),
      keys,
      now,
    );
    const state = acceptRelease(initialUpdateState(), verified);
    expect((await activeRulePack(state, keys, now)).version).toBe("1.0.1");
    const restored = { ...state, active: null };
    expect((await activeRulePack(restored, keys, now)).version).toBe("1.0.0");
    expect(() => acceptRelease(restored, verified)).toThrow(/newer/u);
  });
  it("rejects unknown signers, tampering, invalid signatures and domain confusion", async () => {
    const good = envelope(release());
    for (const changed of [
      { ...good, keyId: "unknown" },
      { ...good, sha256: "0".repeat(64) },
      { ...good, signature: Buffer.alloc(64).toString("base64") },
      { ...good, format: 2 },
      { ...good, url: "private" },
      { ...good, payload: good.payload + "=" },
    ])
      await expect(
        verifyRuleFile(JSON.stringify(changed), keys, now),
      ).rejects.toThrow();
    await expect(
      verifyRuleFile(JSON.stringify(good), [], now),
    ).rejects.toThrow();
    const bytes = Buffer.from(JSON.stringify(release()));
    const wrongDomain = {
      ...good,
      signature: sign("sha256", bytes, {
        key: pair.privateKey,
        dsaEncoding: "ieee-p1363",
      }).toString("base64"),
    };
    await expect(
      verifyRuleFile(JSON.stringify(wrongDomain), keys, now),
    ).rejects.toThrow();
  });
  it("rejects signed but incompatible, expired, future, malformed or unbounded payloads", async () => {
    const good = release();
    const bad = [
      { ...good, engineVersion: "0.0.0" },
      { ...good, sequence: 0 },
      { ...good, sequence: 1.5 },
      { ...good, issuedAt: "2027-02-30T00:00:00Z" },
      { ...good, expiresAt: "2026-12-14T01:00:00Z" },
      { ...good, issuedAt: "2027-01-01T00:00:00Z" },
      { ...good, expiresAt: "2030-01-01T00:00:00Z" },
      { ...good, pack: { ...good.pack, weights: { unknown: 100 } } },
      { ...good, pack: { ...good.pack, weights: { "url-http": 101 } } },
      { ...good, pack: { ...good.pack, code: "alert(1)" } },
      {
        ...good,
        pack: {
          ...good.pack,
          languages: {
            ...good.pack.languages,
            hi: {
              ...good.pack.languages.hi,
              patterns: [
                { id: "text-otp-request", kind: "phrase", phrases: ["(a+)+$"] },
              ],
            },
          },
        },
      },
    ];
    for (const value of bad)
      await expect(
        verifyRuleFile(JSON.stringify(envelope(value)), keys, now),
      ).rejects.toThrow();
    await expect(
      verifyRuleFile(" ".repeat(maxRuleFileBytes + 1), keys, now),
    ).rejects.toThrow();
  });
  it("rejects mismatched or corrupt durable metadata and expired active releases", async () => {
    const verified = await verifyRuleFile(
      JSON.stringify(envelope(release())),
      keys,
      now,
    );
    const state = acceptRelease(initialUpdateState(), verified);
    await expect(
      activeRulePack({ ...state, highestSequence: 2 }, keys, now),
    ).rejects.toThrow();
    await expect(
      activeRulePack({ ...state, highestDigest: "a".repeat(64) }, keys, now),
    ).rejects.toThrow();
    await expect(
      activeRulePack(state, keys, Date.parse("2028-01-01T00:00:00Z")),
    ).rejects.toThrow();
    expect(() => parseUpdateState({ ...state, content: "private" })).toThrow();
    expect(() => parseRulePack({ ...bundledRulePack, code: "x" })).toThrow();
  });
});
