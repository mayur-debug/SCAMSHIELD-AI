import {
  guidance,
  guidanceContent,
  suggestedTopic,
  type Language,
} from "@scamshield/fraud-engine";
import type { AnalysisResult } from "@scamshield/shared-types";
import { node } from "./ui";

export function guidancePanel(result: AnalysisResult, language: Language) {
  const labels = guidanceContent(language),
    content = guidance(language, suggestedTopic(result), result);
  const section = node("section");
  section.lang = language;
  section.append(node("h3", labels.title), node("h4", content.title));
  for (const [label, text] of [
    [labels.why, content.why],
    [labels.verify, content.verify],
    [labels.protect, content.protect],
  ])
    section.append(node("h4", label), node("p", text, "hint"));
  const report = node("details");
  report.append(
    node("summary", labels.reportTitle),
    node("p", content.report, "hint"),
  );
  section.append(report, node("p", content.disclaimer, "hint"));
  return section;
}
