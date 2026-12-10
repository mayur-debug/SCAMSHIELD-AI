import {
  InputValidationError,
  parseMailbox,
  type DetectionInput,
} from "./input";
import { assessUrl, resemblesBrand } from "./url";
import { limits, rules, type RuleId } from "./specification";

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\u2060\ufeff]/gu, "")
    .replace(/[’‘]/gu, "'")
    .replace(/[-\u2010-\u2015]/gu, " ");
}
function words(value: string): string[] {
  return value.match(/[a-z0-9]+(?:'[a-z]+)?/gu) ?? [];
}
const patterns = rules.patterns.map((pattern) => ({
  id: pattern.id as RuleId,
  scanTypes: pattern.scanTypes,
  phrases: (pattern.phrases ?? []).map((phrase) => words(normalize(phrase))),
  verbs: (pattern.verbs ?? []).map((verb) => words(normalize(verb))),
  targets: (pattern.targets ?? []).map((target) => words(normalize(target))),
  maxGapWords: pattern.maxGapWords ?? 0,
}));
function startsAt(tokens: string[], phrase: string[], index: number): boolean {
  return phrase.every((token, offset) => tokens[index + offset] === token);
}
function negated(tokens: string[], index: number, end = index): boolean {
  return tokens
    .slice(Math.max(0, index - rules.textFeatures.negationWindowWords), end)
    .some((token) => rules.textFeatures.negations.includes(token));
}
function containsPhrase(tokens: string[], phrase: string[]): boolean {
  return tokens.some(
    (_, index) => startsAt(tokens, phrase, index) && !negated(tokens, index),
  );
}
function containsRequest(
  tokens: string[],
  verbs: string[][],
  targets: string[][],
  maxGapWords: number,
): boolean {
  for (const verbTokens of verbs) {
    for (let index = 0; index < tokens.length; index++) {
      if (!startsAt(tokens, verbTokens, index) || negated(tokens, index))
        continue;
      const start = index + verbTokens.length;
      for (
        let targetIndex = start;
        targetIndex <= start + maxGapWords;
        targetIndex++
      ) {
        if (negated(tokens, index, targetIndex)) continue;
        for (const target of targets) {
          // Keep the longer OTP phrase from also being treated as an account password.
          if (
            target.length === 1 &&
            target[0] === "password" &&
            tokens[targetIndex - 1] === "time" &&
            tokens[targetIndex - 2] === "one"
          )
            continue;
          if (startsAt(tokens, target, targetIndex)) return true;
        }
      }
    }
  }
  return false;
}

function hasHighSalary(content: string): boolean {
  const pattern =
    /(?:₹|\brs\.?|\binr)\s*([0-9][0-9,]*)\s*(?:\/\s*|per\s+)(month|week|day)\b/giu;
  const thresholds: Record<string, number> = rules.textFeatures.salaryInr;
  for (const match of content.matchAll(pattern)) {
    const amount = Number(match[1]?.replace(/,/gu, ""));
    const period = match[2]?.toLowerCase() ?? "";
    if (amount > (thresholds[period] ?? Infinity)) return true;
  }
  return false;
}

export function assessText(
  input: Exclude<DetectionInput, { scanType: "url" }>,
): { indicatorIds: RuleId[]; limitations: string[] } {
  const normalized = normalize(input.content);
  if (normalized.length > limits.textCharacters * 4)
    throw new InputValidationError("INPUT_TOO_LONG");
  const sentences = normalized.split(/[.!?;,\r\n]+/u).map(words);
  const indicatorIds: RuleId[] = [];
  const limitations: string[] = [];
  for (const pattern of patterns) {
    if (!pattern.scanTypes.includes(input.scanType)) continue;
    const matched = sentences.some((sentence) => {
      if (pattern.phrases.length) {
        return pattern.phrases.some((phrase) =>
          containsPhrase(sentence, phrase),
        );
      }
      return containsRequest(
        sentence,
        pattern.verbs,
        pattern.targets,
        pattern.maxGapWords,
      );
    });
    if (matched) indicatorIds.push(pattern.id);
  }

  const links = Array.from(
    input.content.matchAll(/(?:https?:\/\/|www\.)[^\s<>"'\u0000-\u001f]+/giu),
  );
  if (links.length > limits.linksPerText)
    throw new InputValidationError("TOO_MANY_LINKS");
  for (const match of links) {
    const candidate = match[0].replace(/[),.;!?]+$/u, "");
    try {
      const assessment = assessUrl(candidate);
      indicatorIds.push(...assessment.indicatorIds);
    } catch (error) {
      if (!(error instanceof InputValidationError)) throw error;
      indicatorIds.push("text-unreadable-link");
      limitations.push(
        "At least one extracted link could not be analyzed within the supported URL syntax and limits.",
      );
    }
  }

  if (input.scanType === "job-offer") {
    if (hasHighSalary(input.content.normalize("NFKC")))
      indicatorIds.push("job-salary");
    const addresses = input.content
      .split(/[\s<>()",;:]+/u)
      .filter((token) => token.includes("@"));
    if (addresses.length > limits.mailboxesPerText)
      throw new InputValidationError("TOO_MANY_MAILBOXES");
    for (const match of addresses) {
      try {
        const mailbox = parseMailbox(match.replace(/[.!?]+$/u, ""));
        if (resemblesBrand(mailbox.domain))
          indicatorIds.push("job-recruiter-domain");
      } catch (error) {
        if (!(error instanceof InputValidationError)) throw error;
      }
    }
  }
  return { indicatorIds, limitations };
}
