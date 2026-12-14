import { analyze, limits, type RulePack } from "@scamshield/fraud-engine";

export function scanUrl(value: string, rulePack?: RulePack) {
  // The engine enforces parsing, schemes, syntax and its shared URL limit again.
  if (value.length > limits.urlCharacters) throw new Error("URL too long.");
  return analyze(
    { scanType: "url", content: value },
    rulePack ? { rulePack } : {},
  );
}
export function currentTabUrl(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > limits.urlCharacters ||
    !/^https?:\/\//iu.test(value)
  )
    throw new Error(
      "Open a regular HTTP or HTTPS webpage, then use the toolbar button. Browser settings, files and protected pages cannot be scanned.",
    );
  return value;
}
