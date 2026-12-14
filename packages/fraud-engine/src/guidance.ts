import content from "../../../resources/translations/guidance.v1.json";
import type { AnalysisResult } from "@scamshield/shared-types";

export const languages = ["en", "hi", "gu"] as const;
export type Language = (typeof languages)[number];
export const guidanceTopics = [
  "general",
  "credentials",
  "payment",
  "job",
  "links",
  "pressure",
] as const;
export type GuidanceTopic = (typeof guidanceTopics)[number];
export function guidanceContent(language: Language) {
  return content.languages[language];
}
export function suggestedTopic(result?: AnalysisResult): GuidanceTopic {
  if (!result) return "general";
  const ids = result.indicators.map((i) => i.id);
  if (
    ids.some((id) =>
      [
        "text-otp-request",
        "text-password-request",
        "text-bank-request",
        "text-identity-request",
        "url-sensitive-query",
      ].includes(id),
    )
  )
    return "credentials";
  if (
    result.scanType === "job-offer" ||
    ids.some((id) => id.startsWith("job-"))
  )
    return "job";
  if (ids.some((id) => ["text-payment", "text-investment"].includes(id)))
    return "payment";
  if (ids.some((id) => ["text-threat", "text-urgency"].includes(id)))
    return "pressure";
  return ids.some(
    (id) =>
      id.startsWith("url-") ||
      ["text-attachment", "text-remote-access"].includes(id),
  )
    ? "links"
    : "general";
}
export function guidance(
  language: Language,
  topic: GuidanceTopic,
  result?: AnalysisResult,
) {
  const dictionary = guidanceContent(language);
  return {
    ...dictionary.topics[topic],
    disclaimer: dictionary.disclaimer,
    report: dictionary.report,
    matchedIndicatorIds: result?.indicators.map((i) => i.id) ?? [],
  };
}
