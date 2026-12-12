import type { AnalysisResult } from "@scamshield/shared-types";
import {
  InputValidationError,
  isRecord,
  parseInput,
  parseMailbox,
} from "./input";
import { assessText } from "./text";
import { assessUrl, resemblesBrand } from "./url";
import { scoreIndicators, validateWeights } from "./scoring";
import {
  engineVersion,
  type RuleId,
  type WeightOverrides,
} from "./specification";

export { InputValidationError } from "./input";
export type { DetectionInput } from "./input";
export { engineVersion, limits, ruleIds } from "./specification";
export type { RuleId, WeightOverrides } from "./specification";
export {
  extractModelFeatures,
  modelFeatureVersion,
  modelInputSize,
  modelTaskFor,
  attachModelAssessment,
} from "./ml-features";

export interface AnalysisOptions {
  weights?: WeightOverrides;
}

export function analyze(
  value: unknown,
  options: AnalysisOptions = {},
): AnalysisResult {
  const input = parseInput(value);
  if (
    !isRecord(options) ||
    Object.keys(options).some((key) => key !== "weights")
  ) {
    throw new InputValidationError("INVALID_WEIGHTS");
  }
  const weights = validateWeights(
    Object.hasOwn(options, "weights") ? options.weights : {},
  );
  const indicatorIds: RuleId[] = [];
  const limitations = [
    "Rule-based analysis only. No machine-learning model was used.",
    "Scores are uncalibrated heuristics. Low risk does not guarantee safety.",
    "No destination was opened. Domain ownership, live reputation, redirects and sender authenticity have not been verified.",
    "Brand checks use a small reference-domain list and limited ASCII substitutions. They can miss impersonation and match legitimate third-party services.",
  ];
  if (input.scanType === "url") {
    const assessment = assessUrl(input.content);
    indicatorIds.push(...assessment.indicatorIds);
    if (assessment.assumedScheme)
      limitations.push(
        "No URL scheme was supplied. HTTPS was assumed for parsing only.",
      );
  } else {
    const assessment = assessText(input);
    indicatorIds.push(...assessment.indicatorIds);
    limitations.push(
      ...assessment.limitations,
      "English patterns and simple negation handling can miss context, obfuscation and other languages. Only HTTP(S) and www-prefixed links are extracted from text.",
    );
  }
  if (input.scanType === "email") {
    const sender =
      input.sender === undefined ? undefined : parseMailbox(input.sender);
    const replyTo =
      input.replyTo === undefined ? undefined : parseMailbox(input.replyTo);
    if (sender && replyTo && sender.address !== replyTo.address)
      indicatorIds.push("email-reply-mismatch");
    if (
      sender &&
      resemblesBrand(
        sender.domain,
        sender.displayName.normalize("NFKC") +
          " " +
          sender.address.split("@")[0],
      )
    )
      indicatorIds.push("email-brand-domain");
    limitations.push(
      "Sender and reply-to fields are user-supplied and unauthenticated. SPF, DKIM, DMARC and full email headers were not checked.",
    );
    if (!sender || !replyTo)
      limitations.push(
        "Sender/reply-to comparison is incomplete because at least one mailbox was not supplied.",
      );
  }
  if (input.scanType === "job-offer") {
    limitations.push(
      "Recruitment, fee and salary rules cannot verify an employer or offer. Salary thresholds cover explicit INR amounts per day, week or month only.",
    );
  }
  return {
    id: globalThis.crypto.randomUUID(),
    scanType: input.scanType,
    ...scoreIndicators(indicatorIds, weights),
    analyzedAt: new Date().toISOString(),
    engineVersion,
    method: "rules",
    limitations: [...new Set(limitations)],
  };
}
