import specification from "../../../resources/fraud-rules/english.v1.json";

export type RuleId = keyof typeof specification.indicators;
export type WeightOverrides = Partial<Record<RuleId, number>>;
export const engineVersion = specification.version;
export const limits = Object.freeze({ ...specification.limits });
export const ruleIds = Object.freeze([
  ...specification.indicatorOrder,
] as RuleId[]);
export const rules = specification;
