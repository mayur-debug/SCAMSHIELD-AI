import type { RiskCategory } from "@scamshield/shared-types";
import { InputValidationError, isRecord } from "./input";
import {
  ruleIds,
  rules,
  type RuleId,
  type WeightOverrides,
} from "./specification";

export function validateWeights(value: unknown): WeightOverrides {
  if (
    !isRecord(value) ||
    Object.entries(value).some(
      ([id, weight]) =>
        !ruleIds.includes(id as RuleId) ||
        typeof weight !== "number" ||
        !Number.isInteger(weight) ||
        weight < 0 ||
        weight > 100,
    )
  )
    throw new InputValidationError("INVALID_WEIGHTS");
  return { ...value };
}
export function scoreIndicators(ids: RuleId[], overrides: WeightOverrides) {
  const indicators = ruleIds
    .filter((id) => ids.includes(id))
    .map((id) => {
      const definition = rules.indicators[id];
      return {
        id,
        severity: definition.severity as RiskCategory,
        explanation: definition.explanation,
        weight: overrides[id] ?? definition.weight,
      };
    });
  const score = Math.min(
    100,
    indicators.reduce((sum, indicator) => sum + indicator.weight, 0),
  );
  const category = rules.riskBands.find((band) => score <= band.maxScore)
    ?.category as RiskCategory;
  const actionKeys = [
    ...new Set(
      indicators.map((indicator) => rules.indicators[indicator.id].action),
    ),
  ];
  const actions: Record<string, string> = rules.actions;
  return {
    indicators,
    score,
    category,
    recommendedActions: actionKeys.map(
      (key) => actions[key] ?? rules.actions["verify-organization"],
    ),
  };
}
