export const scanTypes = [
  "url",
  "email",
  "message",
  "job-offer",
  "screenshot",
  "qr",
  "pdf",
] as const;
export type ScanType = (typeof scanTypes)[number];
export type RiskCategory = "low" | "moderate" | "high" | "very-high";

export interface FraudIndicator {
  id: string;
  severity: RiskCategory;
  explanation: string;
  /** Heuristic contribution before the aggregate score is capped at 100. */
  weight?: number;
}

export interface AnalysisResult {
  id: string;
  scanType: ScanType;
  score: number;
  category: RiskCategory;
  indicators: FraudIndicator[];
  recommendedActions: string[];
  analyzedAt: string;
  engineVersion: string;
  method: "rules" | "hybrid";
  modelVersion?: string;
  limitations: string[];
}
