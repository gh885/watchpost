import { UnavailableError } from "@watchpost/failure"
import { Db, atDatabase, atDecode, epochOf, toDate } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, count, desc, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { enqueue } from "../outbox/postgres.ts"
import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertRuleIdSchema,
  AlertRuleSchema,
  type AlertRuleId,
} from "./model.ts"
import { AlertHitSchema, AlertStore, type RuleStats, type UpdateRuleInput } from "./service.ts"
import { alertHits, alertRuleStates, alertRules } from "./tables.ts"

const ruleSelection = {
  id: alertRules.id,
  project_id: alertRules.projectId,
  name: alertRules.name,
  condition: alertRules.condition,
  throttle_seconds: alertRules.throttleSeconds,
  enabled: alertRules.enabled,
  actions: alertRules.actions,
  created_at: epochOf(alertRules.createdAt),
}

const decodeRule = Schema.decodeUnknownEffect(AlertRuleSchema)
const decodeRules = Schema.decodeUnknownEffect(Schema.Array(AlertRuleSchema))
const decodeHits = Schema.decodeUnknownEffect(Schema.Array(AlertHitSchema))
const decodeRuleId = Schema.decodeUnknownOption(AlertRuleIdSchema)
const encodeCondition = Schema.encodeEffect(AlertConditionSchema)
const encodeActions = Schema.encodeEffect(Schema.Array(AlertActionSchema))

const encodeRuleFields = Effect.fnUntraced(function* (input: UpdateRuleInput) {
  return {
    name: input.name,
    condition: yield* encodeCondition(input.condition).pipe(atDecode),
    throttleSeconds: input.throttleSeconds,
    enabled: input.enabled,
    actions: yield* encodeActions(input.actions).pipe(atDecode),
  }
})

const listRules = (name: string, onlyEnabled: boolean) =>
  Effect.fn(name)(function* (projectId: ProjectId) {
    const rows = yield* (yield* Db)
      .select(ruleSelection)
      .from(alertRules)
      .where(
        and(
          eq(alertRules.projectId, projectId),
          onlyEnabled ? eq(alertRules.enabled, true) : undefined,
        ),
      )
      .orderBy(desc(alertRules.createdAt), desc(alertRules.id))
      .pipe(atDatabase)
    return yield* decodeRules(rows).pipe(atDecode)
  })

export const alertStoreLayer = Layer.succeed(
  AlertStore,
  AlertStore.of({
    rules: listRules("AlertStore.rules", true),
    allRules: listRules("AlertStore.allRules", false),
    createRule: Effect.fn("AlertStore.createRule")(function* (input) {
      const [row] = yield* (yield* Db)
        .insert(alertRules)
        .values({ projectId: input.projectId, ...(yield* encodeRuleFields(input)) })
        .returning(ruleSelection)
        .pipe(atDatabase)
      if (row === undefined) return yield* new UnavailableError({ reason: "规则写入没有返回行" })
      return yield* decodeRule(row).pipe(atDecode)
    }),
    updateRule: Effect.fn("AlertStore.updateRule")(function* (projectId, ruleId, input) {
      const [row] = yield* (yield* Db)
        .update(alertRules)
        .set(yield* encodeRuleFields(input))
        .where(and(eq(alertRules.projectId, projectId), eq(alertRules.id, ruleId)))
        .returning(ruleSelection)
        .pipe(atDatabase)
      return row === undefined ? Option.none() : Option.some(yield* decodeRule(row).pipe(atDecode))
    }),
    deleteRule: Effect.fn("AlertStore.deleteRule")(function* (projectId, ruleId) {
      const result = yield* (yield* Db)
        .delete(alertRules)
        .where(and(eq(alertRules.projectId, projectId), eq(alertRules.id, ruleId)))
        .pipe(atDatabase)
      return (result.rowCount ?? 0) > 0
    }),
    stats: Effect.fn("AlertStore.stats")(function* (projectId) {
      const rows = yield* (yield* Db)
        .select({
          ruleId: alertHits.ruleId,
          hits: count(),
          lastFiredAt:
            sql<number>`extract(epoch from max(${alertHits.firedAt}))::double precision`.mapWith(
              Number,
            ),
        })
        .from(alertHits)
        .where(eq(alertHits.projectId, projectId))
        .groupBy(alertHits.ruleId)
        .pipe(atDatabase)
      const result = new Map<AlertRuleId, RuleStats>()
      for (const row of rows) {
        const ruleId = decodeRuleId(row.ruleId)
        if (Option.isSome(ruleId))
          result.set(ruleId.value, { hits: row.hits, lastFiredAt: Option.some(row.lastFiredAt) })
      }
      return result
    }),
    recentHits: Effect.fn("AlertStore.recentHits")(function* (projectId, limit) {
      const rows = yield* (yield* Db)
        .select({
          id: alertHits.id,
          ruleId: alertHits.ruleId,
          ruleName: alertRules.name,
          projectId: alertHits.projectId,
          issueId: alertHits.issueId,
          eventId: alertHits.eventId,
          observed: alertHits.observed,
          firedAt: epochOf(alertHits.firedAt),
        })
        .from(alertHits)
        .innerJoin(alertRules, eq(alertRules.id, alertHits.ruleId))
        .where(eq(alertHits.projectId, projectId))
        .orderBy(desc(alertHits.firedAt), desc(alertHits.id))
        .limit(limit)
        .pipe(atDatabase)
      return yield* decodeHits(rows).pipe(atDecode)
    }),
    lastFiredAt: Effect.fn("AlertStore.lastFiredAt")(function* (ruleId, issueId) {
      const [row] = yield* (yield* Db)
        .select({ lastFiredAt: epochOf(alertRuleStates.lastFiredAt) })
        .from(alertRuleStates)
        .where(and(eq(alertRuleStates.ruleId, ruleId), eq(alertRuleStates.issueId, issueId)))
        .limit(1)
        .pipe(atDatabase)
      return row === undefined ? Option.none<number>() : Option.some(row.lastFiredAt)
    }),
    record: Effect.fn("AlertStore.record")(function* (input) {
      const db = yield* Db
      const condition = yield* encodeCondition(input.condition).pipe(atDecode)
      const firedAt = toDate(input.firedAt)
      const [hit] = yield* db
        .insert(alertHits)
        .values({
          ruleId: input.ruleId,
          projectId: input.projectId,
          issueId: input.issueId,
          eventId: input.eventId,
          condition,
          observed: input.observed,
          firedAt,
        })
        .onConflictDoNothing({ target: [alertHits.ruleId, alertHits.eventId] })
        .returning({ id: alertHits.id })
        .pipe(atDatabase)
      if (hit === undefined) return
      yield* enqueue(db, hit.id, input)
      yield* db
        .insert(alertRuleStates)
        .values({ ruleId: input.ruleId, issueId: input.issueId, lastFiredAt: firedAt })
        .onConflictDoUpdate({
          target: [alertRuleStates.ruleId, alertRuleStates.issueId],
          set: { lastFiredAt: firedAt, updatedAt: firedAt },
        })
        .pipe(atDatabase)
    }),
  }),
)
