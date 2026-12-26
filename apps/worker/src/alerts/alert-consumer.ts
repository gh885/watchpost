import {
  AlertConditionSchema,
  evaluate,
  matchesEnvironment,
  type AlertRule,
  type Occurrence,
} from "@watchpost/alerts"
import { AlertStore, ruleIssueKey, type HitInput } from "@watchpost/alerts/service"
import { IssueActionSchema, type RecordedAction } from "@watchpost/issues"
import { ActionLog, type OccurrenceCountQuery } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Metric, Option } from "effect"

import { actionLogConsumer } from "../polling.ts"

const fired = Metric.frequency("alert.fired")

type Candidate = {
  readonly entry: RecordedAction
  readonly occurrence: Occurrence
  readonly rule: AlertRule
  readonly stateKey: string
}

const toOccurrence = ({ action }: RecordedAction): Option.Option<Occurrence> =>
  IssueActionSchema.matchOrElse(
    action,
    {
      event_counted: (occurrence) =>
        Option.some({
          type: occurrence.type,
          issueId: occurrence.issueId,
          eventId: occurrence.eventId,
          environment: occurrence.environment,
        }),
      issue_created: (occurrence) =>
        Option.some({
          type: occurrence.type,
          issueId: occurrence.issueId,
          eventId: occurrence.eventId,
          environment: occurrence.environment,
        }),
      issue_regressed: (occurrence) =>
        Option.some({
          type: occurrence.type,
          issueId: occurrence.issueId,
          eventId: occurrence.eventId,
          environment: occurrence.environment,
        }),
    },
    () => Option.none(),
  )

const frequencyKeyOf = (query: OccurrenceCountQuery): string =>
  `${query.issueId}\u0000${String(query.since)}\u0000${Option.getOrElse(query.environment, () => "")}`

const isThrottled = (
  lastFired: ReadonlyMap<string, number>,
  stateKey: string,
  throttleSeconds: number,
  now: number,
): boolean => {
  const previous = lastFired.get(stateKey)
  return previous !== undefined && now - previous < throttleSeconds
}

const buildCandidates = (
  recorded: readonly RecordedAction[],
  rulesByProject: ReadonlyMap<string, readonly AlertRule[]>,
): readonly Candidate[] => {
  const candidates: Candidate[] = []
  for (const entry of recorded) {
    const occurrence = toOccurrence(entry)
    if (Option.isNone(occurrence)) continue
    const rules = rulesByProject.get(entry.projectId) ?? []
    for (const rule of rules) {
      if (entry.position.occurredAt < rule.created_at) continue
      if (!matchesEnvironment(rule.environment, occurrence.value.environment)) continue
      candidates.push({
        entry,
        occurrence: occurrence.value,
        rule,
        stateKey: ruleIssueKey(rule.id, occurrence.value.issueId),
      })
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
  for (const candidate of candidates) {
    const condition = candidate.rule.condition
    if (!AlertConditionSchema.guards.event_frequency(condition)) continue
    if (isThrottled(lastFired, candidate.stateKey, candidate.rule.throttle_seconds, now)) continue
    const query: OccurrenceCountQuery = {
      issueId: candidate.occurrence.issueId,
      since: candidate.entry.position.occurredAt - condition.window_seconds,
      environment: candidate.rule.environment,
    }
    const key = frequencyKeyOf(query)
    if (!uniqueQueries.has(key)) uniqueQueries.set(key, query)
  }
  const counts = new Map<string, number>()
  if (uniqueQueries.size === 0) return counts
  const keys = [...uniqueQueries.keys()]
  const values = yield* (yield* ActionLog).countOccurrencesBatch([...uniqueQueries.values()])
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
      const database = yield* Database
      const now = yield* nowEpochSeconds
      const projectIds = [
        ...new Set(
          recorded.flatMap((entry) =>
            Option.isSome(toOccurrence(entry)) ? [entry.projectId] : [],
          ),
        ),
      ]
      if (projectIds.length === 0) return

      const rulesByProject = yield* alerts.rulesForProjects(projectIds)
      const candidates = buildCandidates(recorded, rulesByProject)
      if (candidates.length === 0) return

      const lastFired = new Map<string, number>(
        yield* alerts.lastFiredAtBatch(
          candidates.map((candidate) => ({
            ruleId: candidate.rule.id,
            issueId: candidate.occurrence.issueId,
          })),
        ),
      )
      const frequencyCounts = yield* prefetchFrequencyCounts(candidates, lastFired, now)

      const hits: HitInput[] = []
      for (const candidate of candidates) {
        const condition = candidate.rule.condition
        const eventsInWindow = AlertConditionSchema.guards.event_frequency(condition)
          ? (frequencyCounts.get(
              frequencyKeyOf({
                issueId: candidate.occurrence.issueId,
                since: candidate.entry.position.occurredAt - condition.window_seconds,
                environment: candidate.rule.environment,
              }),
            ) ?? 0)
          : 0
        const decision = evaluate({
          rule: candidate.rule,
          occurrence: candidate.occurrence,
          eventsInWindow,
          lastFiredAt: Option.fromUndefinedOr(lastFired.get(candidate.stateKey)),
          now,
        })
        if (Option.isNone(decision)) continue
        lastFired.set(candidate.stateKey, now)
        hits.push({
          ruleId: candidate.rule.id,
          ruleName: candidate.rule.name,
          actions: candidate.rule.actions,
          projectId: candidate.entry.projectId,
          issueId: candidate.occurrence.issueId,
          eventId: candidate.occurrence.eventId,
          environment: candidate.occurrence.environment,
          condition: decision.value.condition,
          observed: decision.value.observed,
          firedAt: now,
        })
      }

      if (hits.length === 0) return
      yield* database.transaction(
        Effect.forEach(hits, (hit) => alerts.record(hit), { concurrency: 1 }),
      )
      for (const hit of hits) {
        yield* Metric.update(fired, hit.condition.type)
        yield* Effect.logInfo("告警命中", {
          rule: hit.ruleName,
          issueId: hit.issueId,
          condition: hit.condition.type,
        })
      }
    }),
  })
