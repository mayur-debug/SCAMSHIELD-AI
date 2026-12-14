import bundled from "../../../resources/fraud-rules/multilingual.v1.json";
import type { RuleId, WeightOverrides } from "./specification";
import { InputValidationError } from "./input";

export interface LocalPattern {
  id: RuleId;
  kind: "phrase" | "request";
  phrases?: string[];
  targets?: string[];
  verbs?: string[];
  gap?: number;
}
export interface LanguageRules {
  negations: string[];
  patterns: LocalPattern[];
}
export interface RulePack {
  version: string;
  weights: WeightOverrides;
  languages: { hi: LanguageRules; gu: LanguageRules };
}
export const bundledRulePack: RulePack = {
  version: bundled.version,
  weights: {},
  languages: bundled.languages as RulePack["languages"],
};
export function unicodeWords(value: string): string[] {
  return (
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\u200b-\u200d\u2060\ufeff]/gu, "")
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}
const startsPhrase = (tokens: string[], phrase: string[], at: number) =>
  phrase.length > 0 &&
  phrase.every((word, offset) => tokens[at + offset] === word);
function compile(pack: RulePack) {
  return Object.values(pack.languages).map((language) => ({
    negations: language.negations.map(unicodeWords),
    patterns: language.patterns.map((p) => ({
      ...p,
      phrases: (p.phrases ?? []).map(unicodeWords),
      targets: (p.targets ?? []).map(unicodeWords),
      verbs: (p.verbs ?? []).map(unicodeWords),
    })),
  }));
}
// Cache rule resources only; submitted content is never retained.
const cache = new WeakMap<RulePack, ReturnType<typeof compile>>();
export function assessMultilingual(
  content: string,
  scanType: string,
  pack = bundledRulePack,
): RuleId[] {
  if (!/[\u0900-\u097f\u0a80-\u0aff]/u.test(content)) return [];
  let work = 0;
  const starts = (tokens: string[], phrase: string[], at: number) => {
    work += Math.max(1, phrase.length);
    if (work > 1_000_000) throw new InputValidationError("INPUT_TOO_LONG");
    return startsPhrase(tokens, phrase, at);
  };
  let compiled = cache.get(pack);
  if (!compiled) {
    compiled = compile(pack);
    cache.set(pack, compiled);
  }
  const sentences = content.split(/[.!?;,\r\n।॥]+/u).map(unicodeWords);
  const matches = new Set<RuleId>();
  for (const language of compiled)
    for (const pattern of language.patterns) {
      if (pattern.id.startsWith("job-") && scanType !== "job-offer") continue;
      for (const words of sentences) {
        const negated = (start: number, end: number) =>
          language.negations.some((negation) => {
            for (
              let at = Math.max(0, start - 4);
              at <= Math.min(words.length - 1, end + 3);
              at++
            )
              if (starts(words, negation, at)) return true;
            return false;
          });
        if (pattern.kind === "phrase") {
          if (
            words.some((_, i) =>
              pattern.phrases.some(
                (phrase) =>
                  starts(words, phrase, i) &&
                  !negated(i, i + phrase.length - 1),
              ),
            )
          )
            matches.add(pattern.id);
        } else
          for (let i = 0; i < words.length; i++) {
            for (const target of pattern.targets)
              if (starts(words, target, i)) {
                for (
                  let j = Math.max(0, i - (pattern.gap ?? 0) - 4);
                  j <
                  Math.min(
                    words.length,
                    i + target.length + (pattern.gap ?? 0) + 1,
                  );
                  j++
                ) {
                  for (const verb of pattern.verbs) {
                    const nonoverlapping =
                      j >= i + target.length || j + verb.length <= i;
                    const gap =
                      j >= i ? j - i - target.length : i - j - verb.length;
                    if (
                      nonoverlapping &&
                      gap <= (pattern.gap ?? 0) &&
                      starts(words, verb, j) &&
                      !negated(
                        Math.min(i, j),
                        Math.max(i + target.length, j + verb.length) - 1,
                      )
                    )
                      matches.add(pattern.id);
                  }
                }
              }
          }
      }
    }
  return [...matches];
}
