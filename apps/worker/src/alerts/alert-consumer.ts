import {
  AlertConditionSchema,
  evaluate,
  isThrottled,
  matchesEnvironment,
  type AlertRule,
  ruleIssueKey,
} from "@watchpost/alerts"
import { AlertStore, type HitInput } from "@watchpost/alerts/db"
import { isRecordedOccurrence, type RecordedOccurrence } from "@watchpost/issues"
import { ActionLog, type OccurrenceCountQuery } from "@watchpost/issues/db"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Metric, Option } from "effect"

import { actionLogConsumer } from "../queue/polling.ts"

const fired = Metric.frequency("alert.fired")

type Candidate = {
  readonly entry: RecordedOccurrence
  readonly rule: AlertRule
  readonly stateKey: string
  readonly frequency: Option.Option<OccurrenceCountQuery>
}

const frequencyKeyOf = (query: OccurrenceCountQuery): string =>
  `${query.throughId}\u0000${query.since}\u0000${Option.getOrElse(query.environment, () => "")}`

const buildCandidates = (
  occurrences: readonly RecordedOccurrence[],
  rulesByProject: ReadonlyMap<string, readonly AlertRule[]>,
): readonly Candidate[] => {
  const candidates: Candidate[] = []
  for (const entry of occurrences) {
    const rules = rulesByProject.get(entry.projectId) ?? []
    for (const rule of rules) {
      if (entry.position.occurredAt < rule.createdAt) continue
      if (!matchesEnvironment(rule.environment, entry.action.environment)) continue
      const { issueId } = entry.action
      const frequency = AlertConditionSchema.guards.event_frequency(rule.condition)
        ? Option.some({
            throughId: entry.position.id,
            since: entry.position.occurredAt - rule.condition.window_seconds,
            environment: rule.environment,
          })
        : Option.none()
      candidates.push({ entry, rule, stateKey: ruleIssueKey(rule.id, issueId), frequency })
    }
  }
  return candidates
}

const prefetchFrequencyCounts = Effect.fnUntraced(function* (
  candidates: readonly Candidate[],
  lastFired: ReadonlyMap<string, number>,
  now: number,
) {
  const uniqueQueries = new Map<string, OccurrenceCountQuery>()
  for (const { frequency, rule, stateKey } of candidates) {
    if (Option.isNone(frequency)) continue
    const lastFiredAt = Option.fromUndefinedOr(lastFired.get(stateKey))
    if (isThrottled(lastFiredAt, rule.throttleSeconds, now)) continue
    const key = frequencyKeyOf(frequency.value)
    if (!uniqueQueries.has(key)) uniqueQueries.set(key, frequency.value)
  }
  const counts = new Map<string, number>()
  if (uniqueQueries.size === 0) return counts
  const keys = [...uniqueQueries.keys()]
  const log = yield* ActionLog
  const values = yield* log.countOccurrencesBatch([...uniqueQueries.values()])
  for (const [index, key] of keys.entries()) {
    counts.set(key, values[index] ?? 0)
  }
  return counts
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
      const now = yield* nowEpochSeconds
      const occurrences = recorded.filter(isRecordedOccurrence)
      if (occurrences.length === 0) return []

      const projectIds = new Set(occurrences.map((entry) => entry.projectId))
      const rulesByProject = yield* alerts.rulesForProjects([...projectIds])
      const candidates = buildCandidates(occurrences, rulesByProject)
      if (candidates.length === 0) return []

      const lastFired = yield* alerts.lastFiredAtBatch(
        candidates.map(({ rule, entry }) => ({ ruleId: rule.id, issueId: entry.action.issueId })),
      )
      const frequencyCounts = yield* prefetchFrequencyCounts(candidates, lastFired, now)

      const hits: HitInput[] = []
      for (const { entry, rule, frequency, stateKey } of candidates) {
        const eventsInWindow = Option.isSome(frequency)
          ? (frequencyCounts.get(frequencyKeyOf(frequency.value)) ?? 0)
          : 0
        const decision = evaluate({
          rule,
          occurrence: entry.action,
          eventsInWindow,
          lastFiredAt: Option.fromUndefinedOr(lastFired.get(stateKey)),
          now,
        })
        if (Option.isNone(decision)) continue
        hits.push({
          ruleId: rule.id,
          ruleName: rule.name,
          actions: rule.actions,
          projectId: entry.projectId,
          issueId: entry.action.issueId,
          eventId: entry.action.eventId,
          environment: entry.action.environment,
          condition: decision.value.condition,
          observed: decision.value.observed,
          firedAt: now,
        })
      }

      const recordedHits: HitInput[] = []
      for (const hit of hits) {
        if (yield* alerts.record(hit)) recordedHits.push(hit)
      }
      return recordedHits
    }),
    afterAdvance: (_entries, hits: readonly HitInput[]) =>
      Effect.forEach(
        hits,
        (hit) =>
          Effect.gen(function* () {
            yield* Metric.update(fired, hit.condition.type)
            yield* Effect.logInfo("告警命中", {
              rule: hit.ruleName,
              issueId: hit.issueId,
              condition: hit.condition.type,
            })
          }),
        { discard: true, concurrency: 1 },
      ),
  })
