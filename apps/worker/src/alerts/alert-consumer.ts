import { evaluate, matchesEnvironment, type AlertRule, type Occurrence } from "@watchpost/alerts"
import { AlertStore } from "@watchpost/alerts/service"
import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Metric, Option } from "effect"

import { actionLogConsumer } from "../polling.ts"

const fired = Metric.frequency("alert.fired")

const toOccurrence = ({ action }: RecordedAction): Option.Option<Occurrence> =>
  action.type === "event_counted" ||
  action.type === "issue_created" ||
  action.type === "issue_regressed"
    ? Option.some({
        type: action.type,
        issueId: action.issueId,
        eventId: action.eventId,
        environment: action.environment,
      })
    : Option.none()

const decide = Effect.fn("alerts.decide")(function* (
  rule: AlertRule,
  occurrence: Occurrence,
  occurredAt: number,
  now: number,
) {
  if (!matchesEnvironment(rule.environment, occurrence.environment)) {
    return Option.none()
  }
  const log = yield* ActionLog
  const alerts = yield* AlertStore
  const eventsInWindow =
    rule.condition.type === "event_frequency"
      ? yield* log.countOccurrences(
          occurrence.issueId,
          occurredAt - rule.condition.window_seconds,
          rule.environment,
        )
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
      const now = yield* nowEpochSeconds
      const rulesByProject = new Map<string, readonly AlertRule[]>()
      for (const entry of recorded) {
        const occurrence = toOccurrence(entry)
        if (Option.isNone(occurrence)) continue
        let rules = rulesByProject.get(entry.projectId)
        if (rules === undefined) {
          rules = yield* alerts.rules(entry.projectId)
          rulesByProject.set(entry.projectId, rules)
        }
        for (const rule of rules) {
          if (entry.position.occurredAt < rule.created_at) continue
          const decision = yield* decide(rule, occurrence.value, entry.position.occurredAt, now)
          if (Option.isNone(decision)) continue
          yield* database.transaction(
            alerts.record({
              ruleId: rule.id,
              ruleName: rule.name,
              actions: rule.actions,
              projectId: entry.projectId,
              issueId: occurrence.value.issueId,
              eventId: occurrence.value.eventId,
              environment: occurrence.value.environment,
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
