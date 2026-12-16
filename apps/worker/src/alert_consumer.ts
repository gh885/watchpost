import { evaluate, type AlertRule, type Occurrence } from "@watchpost/alerts"
import { AlertStore } from "@watchpost/alerts/service"
import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { DateTime, Effect, Metric, Option } from "effect"

import { actionLogConsumer } from "./polling.ts"

const fired = Metric.frequency("alert.fired")

const toOccurrence = ({ action }: RecordedAction): Option.Option<Occurrence> =>
  action.type === "status_changed" ||
  action.type === "priority_changed" ||
  action.type === "assignee_changed" ||
  action.type === "issue_deleted"
    ? Option.none()
    : Option.some({ type: action.type, issueId: action.issueId, eventId: action.eventId })

const decide = Effect.fn("alerts.decide")(function* (
  rule: AlertRule,
  occurrence: Occurrence,
  now: number,
) {
  const log = yield* ActionLog
  const alerts = yield* AlertStore
  const eventsInWindow =
    rule.condition.type === "event_frequency"
      ? yield* log.countOccurrences(occurrence.issueId, now - rule.condition.window_seconds)
      : 0
  const lastFiredAt = yield* alerts.lastFiredAt(rule.id, occurrence.issueId)
  return evaluate({ rule, occurrence, eventsInWindow, lastFiredAt, now })
})

export const alertConsumer = (options: { readonly pollMilliseconds: number }) =>
  actionLogConsumer({
    consumerName: "alerts",
    span: "alerts.drain",
    errorMessage: "告警求值失败",
    doneMessage: "告警求值完成",
    pollMilliseconds: options.pollMilliseconds,
    process: Effect.fnUntraced(function* (recorded) {
      const alerts = yield* AlertStore
      const database = yield* Database
      const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
      for (const entry of recorded) {
        const occurrence = toOccurrence(entry)
        if (Option.isNone(occurrence)) continue
        const rules = yield* alerts.rules(entry.projectId)
        for (const rule of rules) {
          if (entry.position.occurredAt < rule.created_at) continue
          const decision = yield* decide(rule, occurrence.value, now)
          if (Option.isNone(decision)) continue
          yield* database.transaction(
            alerts.record({
              ruleId: rule.id,
              ruleName: rule.name,
              actions: rule.actions,
              projectId: entry.projectId,
              issueId: occurrence.value.issueId,
              eventId: occurrence.value.eventId,
              condition: decision.value.condition,
              observed: decision.value.observed,
              firedAt: now,
            }),
          )
          yield* Metric.update(fired, rule.condition.type)
          yield* Effect.logInfo("告警命中", {
            rule: rule.name,
            issueId: occurrence.value.issueId,
            condition: rule.condition.type,
          })
        }
      }
    }),
  })
