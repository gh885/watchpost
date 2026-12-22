import { Option } from "effect"

import type { AlertCondition, AlertRule, Occurrence } from "./model.ts"

export type Evaluation = {
  readonly condition: AlertCondition
  readonly observed: number
}

export const matchesEnvironment = (
  ruleEnvironment: Option.Option<string>,
  occurrenceEnvironment: Option.Option<string>,
): boolean =>
  Option.isNone(ruleEnvironment) ||
  Option.exists(occurrenceEnvironment, (env) => env === ruleEnvironment.value)

export const evaluate = (input: {
  readonly rule: AlertRule
  readonly occurrence: Occurrence
  readonly eventsInWindow: number
  readonly lastFiredAt: Option.Option<number>
  readonly now: number
}): Option.Option<Evaluation> => {
  if (!matchesEnvironment(input.rule.environment, input.occurrence.environment)) {
    return Option.none()
  }
  if (Option.exists(input.lastFiredAt, (t) => input.now - t < input.rule.throttle_seconds)) {
    return Option.none()
  }
  const { condition } = input.rule
  if (condition.type === "new_issue") {
    return input.occurrence.type === "issue_created"
      ? Option.some({ condition, observed: 1 })
      : Option.none()
  }
  if (condition.type === "regression") {
    return input.occurrence.type === "issue_regressed"
      ? Option.some({ condition, observed: 1 })
      : Option.none()
  }
  return input.occurrence.type === "event_counted" && input.eventsInWindow > condition.threshold
    ? Option.some({ condition, observed: input.eventsInWindow })
    : Option.none()
}
