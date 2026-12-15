import { evaluate, type AlertRule, type Occurrence } from "@watchpost/alerts"
import { AlertStore } from "@watchpost/alerts/service"
import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { Cause, DateTime, Duration, Effect, Layer, Metric, Option, Schedule } from "effect"

const CONSUMER_NAME = "alerts"

const BATCH_SIZE = 100

const toOccurrence = (recorded: RecordedAction): Option.Option<Occurrence> => {
  const action = recorded.action
  if (action.type === "status_changed" || action.type === "priority_changed") return Option.none()
  if (action.type === "assignee_changed" || action.type === "issue_deleted") return Option.none()
  return Option.some({
    type: action.type,
    issueId: action.issueId,
    eventId: action.eventId,
  })
}

export const alertConsumer = (options: { readonly pollMilliseconds: number }) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const log = yield* ActionLog
      const alerts = yield* AlertStore
      const database = yield* Database
      const fired = Metric.frequency("alert.fired")

      const decide = Effect.fn("alerts.decide")(function* (
        rule: AlertRule,
        occurrence: Occurrence,
        now: number,
      ) {
        const eventsInWindow =
          rule.condition.type === "event_frequency"
            ? yield* log.countOccurrences(occurrence.issueId, now - rule.condition.window_seconds)
            : 0
        const lastFiredAt = yield* alerts.lastFiredAt(rule.id, occurrence.issueId)
        return evaluate({ rule, occurrence, eventsInWindow, lastFiredAt, now })
      })

      const drain = Effect.fn("alerts.drain")(function* () {
        const cursor = yield* log.cursor(CONSUMER_NAME)
        const recorded = yield* log.read({ cursor, limit: BATCH_SIZE })
        const last = recorded.at(-1)
        if (last === undefined) {
          yield* Effect.sleep(Duration.millis(options.pollMilliseconds))
          return
        }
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
        yield* log.advance(CONSUMER_NAME, last.position)
        yield* Effect.logDebug("告警求值完成", { count: recorded.length, position: last.position })
      })

      yield* drain().pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError("告警求值失败", cause).pipe(Effect.andThen(Effect.sleep("1 second"))),
        ),
        Effect.repeat(Schedule.forever),
      )
    }),
  )
