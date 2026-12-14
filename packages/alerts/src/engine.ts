import { Option } from "effect"

import type { AlertRule, Occurrence } from "./alert-store.ts"
import type { AlertCondition } from "./model.ts"

export type Evaluation = {
  readonly condition: AlertCondition
  readonly observed: number
}

export const evaluate = (input: {
  readonly rule: AlertRule
  readonly occurrence: Occurrence
  readonly eventsInWindow: number
  readonly lastFiredAt: Option.Option<number>
  readonly now: number
}): Option.Option<Evaluation> => {
  const throttled = Option.match(input.lastFiredAt, {
    onNone: () => false,
    onSome: (firedAt) => input.now - firedAt < input.rule.throttle_seconds,
  })
  if (throttled) return Option.none()
  const condition = input.rule.condition
  if (condition.type === "new_issue")
    return input.occurrence.type === "issue_created"
      ? Option.some({ condition, observed: 1 })
      : Option.none()
  if (condition.type === "regression")
    return input.occurrence.type === "issue_regressed"
      ? Option.some({ condition, observed: 1 })
      : Option.none()
  return input.occurrence.type === "event_counted" && input.eventsInWindow > condition.threshold
    ? Option.some({ condition, observed: input.eventsInWindow })
    : Option.none()
}
