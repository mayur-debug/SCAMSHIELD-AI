import specification from "../../../resources/ml/features.v1.json";
import type {
  AnalysisResult,
  ModelAssessment,
  ModelTask,
} from "@scamshield/shared-types";

export const modelFeatureVersion = specification.version;
export const modelInputSize = (task: ModelTask) =>
  task === "url-phishing"
    ? specification.urlFeatureOrder.length
    : specification.textDimensions;
export function modelTaskFor(scanType: string): ModelTask | null {
  return scanType === "url"
    ? "url-phishing"
    : scanType === "message"
      ? "sms-spam"
      : null;
}
function asciiLower(value: string): string {
  return value.replace(/[A-Z]/gu, (char) =>
    String.fromCharCode(char.charCodeAt(0) + 32),
  );
}
function checked(value: string, limit: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw new Error("Model input exceeds its supported limits.");
  return asciiLower(value.replace(/^[\x09-\x0d\x20]+|[\x09-\x0d\x20]+$/gu, ""));
}
export function extractModelFeatures(
  task: ModelTask,
  value: string,
): Float32Array {
  if (task === "url-phishing") {
    const raw = checked(value, specification.maxUrlCharacters);
    const length = raw.length;
    const rest = raw.replace(/^https?:\/\//u, "");
    const authority = rest.split(/[/?#]/u, 1)[0] ?? "";
    const remainder = rest.slice(authority.length).split("#", 1)[0] ?? "";
    const path = remainder.split("?", 1)[0] ?? "";
    const query = remainder.includes("?")
      ? remainder.slice(remainder.indexOf("?") + 1)
      : "";
    const host = (authority.split("@").at(-1) ?? "").split(":", 1)[0] ?? "";
    let digits = 0,
      letters = 0,
      nonAscii = 0;
    for (let index = 0; index < length; index++) {
      const code = raw.charCodeAt(index);
      if (code >= 48 && code <= 57) digits++;
      if (code >= 97 && code <= 122) letters++;
      if (code >= 128) nonAscii++;
    }
    const values = [
      length / specification.maxUrlCharacters,
      digits / length,
      letters / length,
      nonAscii / length,
    ];
    for (const item of specification.urlCounts)
      values.push(
        Math.min(raw.split(item.character).length - 1, item.cap) / item.cap,
      );
    values.push(
      Number(raw.startsWith("http://")),
      Number(raw.startsWith("https://")),
      Math.min(authority.length, 256) / 256,
      Math.min(authority.split(".").length - 1, 16) / 16,
      Math.min(path.length, 8192) / 8192,
      Math.min(query.length, 8192) / 8192,
      Math.min(
        Math.max(
          0,
          ...[...raw.matchAll(/[0-9]+/gu)].map((match) => match[0].length),
        ),
        64,
      ) / 64,
      specification.urlKeywords.filter((word) => raw.includes(word)).length /
        specification.urlKeywords.length,
      Number(/^[0-9]+(?:\.[0-9]+){3}$/u.test(host)),
      Number(authority.includes("xn--")),
    );
    return new Float32Array(values);
  }
  if (task !== "sms-spam") throw new Error("Unsupported model task.");
  const raw = checked(value, specification.maxTextCharacters)
    .replace(/(?:https?:\/\/|www\.)[^\x09-\x0d\x20<>]+/gu, " <url> ")
    .replace(/[0-9]+/gu, " <num> ")
    .replace(/[’‘]/gu, "'");
  const tokens = raw.match(/<url>|<num>|[a-z]+(?:'[a-z]+)?/gu) ?? [];
  if (!tokens.length || tokens.length > specification.maxTokens)
    throw new Error("Model token limits were exceeded.");
  const vector = new Float32Array(specification.textDimensions);
  function add(key: string) {
    let hash = 2166136261;
    for (let index = 0; index < key.length; index++)
      hash = Math.imul(hash ^ key.charCodeAt(index), 16777619) >>> 0;
    const index = hash % vector.length;
    vector[index] = (vector[index] ?? 0) + 1;
  }
  tokens.forEach((token, index) => {
    add("u:" + token);
    if (index > 0) add("b:" + tokens[index - 1] + " " + token);
  });
  return vector;
}

export function attachModelAssessment(
  result: AnalysisResult,
  assessment: ModelAssessment,
  version: string,
): AnalysisResult {
  if (
    !/^\d+\.\d+\.\d+$/u.test(version) ||
    version.length > 32 ||
    !["url-phishing", "sms-spam"].includes(assessment.task) ||
    !Number.isFinite(assessment.signal) ||
    assessment.signal < 0 ||
    assessment.signal > 1 ||
    !Number.isFinite(assessment.threshold) ||
    assessment.threshold <= 0 ||
    assessment.threshold >= 1 ||
    assessment.positive !== assessment.signal >= assessment.threshold
  )
    throw new Error("Invalid model assessment.");
  return {
    ...result,
    method: "hybrid",
    modelVersion: version,
    modelAssessment: {
      task: assessment.task,
      signal: assessment.signal,
      threshold: assessment.threshold,
      positive: assessment.positive,
    },
    limitations: [
      ...result.limitations.filter(
        (line) =>
          line !==
          "Rule-based analysis only. No machine-learning model was used.",
      ),
      "A local experimental model supplied a separate classification. The 0–100 score and indicator weights still come entirely from rules.",
      "Model signals are uncalibrated classifier outputs, not real-world fraud probabilities. Historical dataset performance does not establish current safety.",
      assessment.task === "sms-spam"
        ? "The English SMS model learned spam/ham labels. Spam is not synonymous with fraud; email, recruitment and other languages are outside its evaluated scope."
        : "The URL model uses lexical text only. It cannot verify a website or its current contents.",
    ],
  };
}
