import type { AnalysisResult } from "@scamshield/shared-types";
import { download } from "../lib/history";
import { GuidanceAssistant } from "./guidance";
export const riskLabels = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  "very-high": "Very high",
};
export function Result({ result }: { result: AnalysisResult }) {
  return (
    <section
      className="card result"
      aria-labelledby="result-heading"
      tabIndex={-1}
    >
      <div className="section-heading">
        <h2 id="result-heading">Analysis result</h2>
        <button
          className="secondary"
          onClick={() =>
            download(
              JSON.stringify(result, null, 2),
              "scamshield-result.json",
              "application/json",
            )
          }
        >
          Export result
        </button>
      </div>
      <div className={"risk-score risk-" + result.category}>
        <strong>
          {result.score}
          <small> / 100</small>
        </strong>
        <span>{riskLabels[result.category]} risk indicators</span>
      </div>
      <p>
        Heuristic rule-based assessment. A low-risk result does not guarantee
        safety.
      </p>
      {result.modelAssessment && (
        <div className="notice">
          <h3>Local ML assessment</h3>
          <p>
            {result.modelAssessment.positive
              ? result.modelAssessment.task === "url-phishing"
                ? "Phishing-like URL signal"
                : "Spam-like SMS signal"
              : "Below the model alert threshold"}
          </p>
          <p>
            Experimental classification; neither a safety verdict nor a
            calibrated fraud probability. The score above still comes from
            rules. Model {result.modelVersion}.
          </p>
        </div>
      )}
      <h3>Detected indicators</h3>
      {result.indicators.length ? (
        <ul className="indicator-list">
          {result.indicators.map((indicator) => (
            <li key={indicator.id}>
              <div>
                <strong>{indicator.id.replace(/-/gu, " ")}</strong>
                <span className={"risk-label risk-" + indicator.severity}>
                  {riskLabels[indicator.severity]} · +{indicator.weight ?? 0}
                </span>
              </div>
              <p>{indicator.explanation}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          The current rules found no matching indicators in the analyzed
          content.
        </p>
      )}
      <h3>Recommended precautions</h3>
      <ul className="plain-list">
        {(result.recommendedActions.length
          ? result.recommendedActions
          : [
              "Verify unexpected requests using contact details you find independently.",
            ]
        ).map((action) => (
          <li key={action}>{action}</li>
        ))}
      </ul>
      <details>
        <summary>Analysis limitations and metadata</summary>
        <ul className="plain-list">
          {result.limitations.map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
        </ul>
        <p>
          Engine {result.engineVersion} ·{" "}
          {new Date(result.analyzedAt).toLocaleString()} · {result.id}
        </p>
      </details>
      <p className="hint">Rule pack {result.rulePackVersion ?? "legacy"}</p>
      <GuidanceAssistant key={result.id} result={result} />
    </section>
  );
}
