import { Option } from "effect"

import {
  AlertConditionSchema,
  type AlertCondition,
  type AlertRule,
  type Occurrence,
} from "./model.ts"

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

export const isThrottled = (
  lastFiredAt: Option.Option<number>,
  throttleSeconds: number,
  now: number,
): boolean => Option.exists(lastFiredAt, (previous) => now - previous < throttleSeconds)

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
  if (isThrottled(input.lastFiredAt, input.rule.throttle_seconds, input.now)) {
    return Option.none()
  }
  const { condition } = input.rule
  return AlertConditionSchema.match(condition, {
    new_issue: () =>
      input.occurrence.type === "issue_created"
        ? Option.some({ condition, observed: 1 })
        : Option.none(),
    regression: () =>
      input.occurrence.type === "issue_regressed"
        ? Option.some({ condition, observed: 1 })
        : Option.none(),
    event_frequency: (frequency) =>
      input.occurrence.type === "event_counted" && input.eventsInWindow > frequency.threshold
        ? Option.some({ condition, observed: input.eventsInWindow })
        : Option.none(),
  })
}
