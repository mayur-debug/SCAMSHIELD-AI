import {
  engineVersion,
  ruleIds,
  type RuleId,
  type WeightOverrides,
} from "./specification";
import {
  bundledRulePack,
  unicodeWords,
  type LocalPattern,
  type LanguageRules,
  type RulePack,
} from "./multilingual";
import { isRecord } from "./input";

export const maxRuleFileBytes = 128 * 1024;
export const maxRulePayloadBytes = 64 * 1024;
export const signatureDomain = "ScamShield AI offline rules v1\n";
export interface TrustedKey {
  id: string;
  spki: string;
}
export interface SignedEnvelope {
  format: 1;
  keyId: string;
  payload: string;
  sha256: string;
  signature: string;
}
export interface RuleRelease {
  format: 1;
  engineVersion: string;
  sequence: number;
  issuedAt: string;
  expiresAt: string;
  pack: RulePack;
}
export interface VerifiedRelease {
  envelope: SignedEnvelope;
  release: RuleRelease;
}
const bad = () =>
  new Error(
    "Rule file rejected: signature, compatibility, limits or release metadata is invalid.",
  );
function shallowJson(raw: string): unknown {
  let depth = 0,
    quoted = false,
    escaped = false;
  for (const char of raw) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") {
      if (++depth > 16) throw bad();
    } else if (char === "}" || char === "]") {
      if (--depth < 0) throw bad();
    }
  }
  if (depth !== 0 || quoted) throw bad();
  return JSON.parse(raw);
}
function object(
  value: unknown,
  required: string[],
  optional: string[] = [],
): Record<string, unknown> {
  if (
    !isRecord(value) ||
    required.some((k) => !Object.hasOwn(value, k)) ||
    Object.keys(value).some((k) => ![...required, ...optional].includes(k))
  )
    throw bad();
  return value;
}
export function validVersion(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/u.test(value)
  );
}
function strings(value: unknown, max: number): string[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > max ||
    value.some(
      (s) =>
        typeof s !== "string" ||
        s.length > 80 ||
        !s.length ||
        !/^[\p{L}\p{M}\p{N} '’-]+$/u.test(s) ||
        unicodeWords(s).length < 1 ||
        unicodeWords(s).length > 6,
    )
  )
    throw bad();
  if (new Set(value).size !== value.length) throw bad();
  return value as string[];
}
export function parseRulePack(value: unknown): RulePack {
  const pack = object(value, ["version", "weights", "languages"]);
  if (!validVersion(pack.version)) throw bad();
  const weights: WeightOverrides = {};
  if (
    !isRecord(pack.weights) ||
    Object.keys(pack.weights).length > ruleIds.length
  )
    throw bad();
  for (const [id, weight] of Object.entries(pack.weights)) {
    if (
      !ruleIds.includes(id as RuleId) ||
      typeof weight !== "number" ||
      !Number.isInteger(weight) ||
      weight < 0 ||
      weight > 100
    )
      throw bad();
    weights[id as RuleId] = weight;
  }
  const languages = object(pack.languages, ["hi", "gu"]);
  const parseLanguage = (value: unknown): LanguageRules => {
    const language = object(value, ["negations", "patterns"]);
    if (
      !Array.isArray(language.patterns) ||
      language.patterns.length > 32 ||
      !language.patterns.length
    )
      throw bad();
    const patterns = language.patterns.map((value): LocalPattern => {
      const base = object(
        value,
        ["id", "kind"],
        ["phrases", "targets", "verbs", "gap"],
      );
      if (
        typeof base.id !== "string" ||
        !ruleIds.includes(base.id as RuleId) ||
        !/^(text|job)-/u.test(base.id) ||
        base.id === "text-unreadable-link"
      )
        throw bad();
      const id = base.id as RuleId;
      if (base.kind === "phrase") {
        object(value, ["id", "kind", "phrases"]);
        return { id, kind: "phrase", phrases: strings(base.phrases, 12) };
      }
      object(value, ["id", "kind", "targets", "verbs", "gap"]);
      if (
        base.kind !== "request" ||
        typeof base.gap !== "number" ||
        !Number.isInteger(base.gap) ||
        base.gap < 0 ||
        base.gap > 4
      )
        throw bad();
      return {
        id,
        kind: "request",
        targets: strings(base.targets, 12),
        verbs: strings(base.verbs, 12),
        gap: base.gap,
      };
    });
    return { negations: strings(language.negations, 12), patterns };
  };
  return {
    version: pack.version,
    weights,
    languages: {
      hi: parseLanguage(languages.hi),
      gu: parseLanguage(languages.gu),
    },
  };
}
export function base64Bytes(
  value: unknown,
  max: number,
): Uint8Array<ArrayBuffer> {
  if (
    typeof value !== "string" ||
    value.length > Math.ceil(max / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(
      value,
    )
  )
    throw bad();
  const decoded = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  if (
    decoded.byteLength > max ||
    btoa(String.fromCharCode(...decoded)) !== value
  )
    throw bad();
  return decoded;
}
export async function verifyRuleFile(
  raw: string,
  trusted: readonly TrustedKey[],
  now = Date.now(),
): Promise<VerifiedRelease> {
  if (
    raw.length > maxRuleFileBytes ||
    new TextEncoder().encode(raw).byteLength > maxRuleFileBytes
  )
    throw bad();
  const parsed = object(shallowJson(raw), [
    "format",
    "keyId",
    "payload",
    "sha256",
    "signature",
  ]);
  if (
    parsed.format !== 1 ||
    typeof parsed.keyId !== "string" ||
    !/^[a-z0-9-]{1,64}$/u.test(parsed.keyId) ||
    typeof parsed.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/u.test(parsed.sha256)
  )
    throw bad();
  const key = trusted.find((k) => k.id === parsed.keyId);
  if (!key) throw bad();
  const payload = base64Bytes(parsed.payload, maxRulePayloadBytes);
  if (payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf)
    throw bad();
  const signature = base64Bytes(parsed.signature, 64);
  if (signature.length !== 64) throw bad();
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", payload)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== parsed.sha256) throw bad();
  const publicKey = await crypto.subtle.importKey(
    "spki",
    base64Bytes(key.spki, 256),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const prefix = new TextEncoder().encode(signatureDomain);
  const signed = new Uint8Array(prefix.length + payload.length);
  signed.set(prefix);
  signed.set(payload, prefix.length);
  if (
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      signature,
      signed,
    ))
  )
    throw bad();
  const data = object(
    shallowJson(new TextDecoder("utf-8", { fatal: true }).decode(payload)),
    ["format", "engineVersion", "sequence", "issuedAt", "expiresAt", "pack"],
  );
  if (
    data.format !== 1 ||
    data.engineVersion !== engineVersion ||
    typeof data.sequence !== "number" ||
    !Number.isSafeInteger(data.sequence) ||
    data.sequence < 1 ||
    data.sequence > 1_000_000_000
  )
    throw bad();
  const date = (v: unknown) => {
    if (
      typeof v !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(v)
    )
      return NaN;
    const time = Date.parse(v);
    return Number.isFinite(time) &&
      new Date(time).toISOString() === v.replace(/(?<!\.\d{3})Z$/u, ".000Z")
      ? time
      : NaN;
  };
  const issued = date(data.issuedAt),
    expires = date(data.expiresAt);
  if (
    !Number.isFinite(issued) ||
    !Number.isFinite(expires) ||
    issued > now + 300_000 ||
    expires <= now ||
    expires <= issued ||
    expires - issued > 366 * 86400000
  )
    throw bad();
  const pack = parseRulePack(data.pack);
  if (pack.version === bundledRulePack.version) throw bad();
  return {
    envelope: parsed as unknown as SignedEnvelope,
    release: {
      format: 1,
      engineVersion,
      sequence: data.sequence,
      issuedAt: data.issuedAt as string,
      expiresAt: data.expiresAt as string,
      pack,
    },
  };
}
export interface UpdateState {
  format: 1;
  highestSequence: number;
  highestDigest: string;
  active: SignedEnvelope | null;
}
export function initialUpdateState(): UpdateState {
  return { format: 1, highestSequence: 0, highestDigest: "", active: null };
}
export function parseUpdateState(value: unknown): UpdateState {
  if (value === undefined || value === null) return initialUpdateState();
  const state = object(value, [
    "format",
    "highestSequence",
    "highestDigest",
    "active",
  ]);
  if (
    state.format !== 1 ||
    typeof state.highestSequence !== "number" ||
    !Number.isSafeInteger(state.highestSequence) ||
    state.highestSequence < 0 ||
    state.highestSequence > 1_000_000_000 ||
    typeof state.highestDigest !== "string" ||
    !(state.highestSequence === 0
      ? state.highestDigest === ""
      : /^[a-f0-9]{64}$/u.test(state.highestDigest))
  )
    throw bad();
  if (state.active !== null)
    object(state.active, ["format", "keyId", "payload", "sha256", "signature"]);
  return state as unknown as UpdateState;
}
export function acceptRelease(
  previous: UpdateState,
  verified: VerifiedRelease,
): UpdateState {
  const { sequence } = verified.release;
  if (sequence <= previous.highestSequence)
    throw new Error(
      "Rule update rejected: use a newer release sequence. Restoring bundled rules does not erase this protection.",
    );
  return {
    format: 1,
    highestSequence: sequence,
    highestDigest: verified.envelope.sha256,
    active: verified.envelope,
  };
}
export async function activeRulePack(
  state: UpdateState,
  trusted: readonly TrustedKey[],
  now = Date.now(),
): Promise<RulePack> {
  if (!state.active) return bundledRulePack;
  const verified = await verifyRuleFile(
    JSON.stringify(state.active),
    trusted,
    now,
  );
  if (
    verified.release.sequence !== state.highestSequence ||
    verified.envelope.sha256 !== state.highestDigest
  )
    throw bad();
  return verified.release.pack;
}
