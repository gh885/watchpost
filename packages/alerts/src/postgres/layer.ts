import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import { epochOf, epochSeconds, toDate, Db, type Queryable } from "@watchpost/postgres"
import { EventIdSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { and, count, desc, eq, sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Effect, Layer, Option, Schema, SchemaGetter } from "effect"
import {
  AlertRuleSchema,
  AlertStore,
  type AlertHit,
  type CreateRuleInput,
  type HitInput,
  type RuleStats,
  type UpdateRuleInput,
} from "../alert-store.ts"
import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertRuleIdSchema,
  type AlertRuleId,
} from "../model.ts"
import { enqueue } from "./outbox.ts"
import { alertHits, alertRuleStates, alertRules } from "./schema.ts"

const toUnavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const toCorrupt = (cause: unknown) => withCause(new CorruptError(), cause)

const ruleColumns = createSelectSchema(alertRules, { createdAt: () => epochSeconds })

const ruleRow = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  name: Schema.String,
  condition: AlertConditionSchema,
  throttleSeconds: ruleColumns.fields.throttleSeconds,
  enabled: ruleColumns.fields.enabled,
  actions: Schema.Array(AlertActionSchema),
  createdAt: ruleColumns.fields.createdAt,
})

const alertRuleCodec = ruleRow.pipe(
  Schema.decodeTo(AlertRuleSchema, {
    decode: SchemaGetter.transform((row: typeof ruleRow.Type): typeof AlertRuleSchema.Encoded => ({
      id: row.id,
      project_id: row.projectId,
      name: row.name,
      condition: row.condition,
      throttle_seconds: row.throttleSeconds,
      enabled: row.enabled,
      actions: row.actions,
      created_at: row.createdAt,
    })),
    encode: SchemaGetter.transform((rule: typeof AlertRuleSchema.Encoded): typeof ruleRow.Type => ({
      id: rule.id,
      projectId: rule.project_id,
      name: rule.name,
      condition: rule.condition,
      throttleSeconds: rule.throttle_seconds,
      enabled: rule.enabled,
      actions: rule.actions,
      createdAt: rule.created_at,
    })),
  }),
)

const decodeRule = Schema.decodeUnknownEffect(alertRuleCodec)

const encodeCondition = Schema.encodeEffect(AlertConditionSchema)

const decodeRuleId = Schema.decodeUnknownOption(AlertRuleIdSchema)
const decodeProjectId = Schema.decodeUnknownOption(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownOption(IssueIdSchema)
const decodeEventId = Schema.decodeUnknownOption(EventIdSchema)

const hitRowSchema = Schema.Struct({
  id: Schema.String,
  ruleId: Schema.String,
  ruleName: Schema.String,
  projectId: Schema.String,
  issueId: Schema.String,
  eventId: Schema.String,
  observed: Schema.Int,
  firedAt: Schema.Finite,
})

type HitRow = typeof hitRowSchema.Type

const decodeHit = Effect.fn("alerts.decodeHit")(function* (row: HitRow) {
  const ruleId = decodeRuleId(row.ruleId)
  const projectId = decodeProjectId(row.projectId)
  const issueId = decodeIssueId(row.issueId)
  const eventId = decodeEventId(row.eventId)
  if (Option.isNone(ruleId)) return yield* toCorrupt(`非法规则 id: ${row.ruleId}`)
  if (Option.isNone(projectId)) return yield* toCorrupt(`非法项目 id: ${row.projectId}`)
  if (Option.isNone(issueId)) return yield* toCorrupt(`非法 issue id: ${row.issueId}`)
  if (Option.isNone(eventId)) return yield* toCorrupt(`非法事件 id: ${row.eventId}`)
  return {
    id: row.id,
    ruleId: ruleId.value,
    ruleName: row.ruleName,
    projectId: projectId.value,
    issueId: issueId.value,
    eventId: eventId.value,
    observed: row.observed,
    firedAt: row.firedAt,
  } satisfies AlertHit
})

const listRules = Effect.fn("alerts.listRules")(function* (
  db: Queryable,
  projectId: string,
  onlyEnabled: boolean,
) {
  const rows = yield* db
    .select()
    .from(alertRules)
    .where(
      onlyEnabled
        ? and(eq(alertRules.projectId, projectId), eq(alertRules.enabled, true))
        : eq(alertRules.projectId, projectId),
    )
    .orderBy(desc(alertRules.createdAt), desc(alertRules.id))
    .pipe(Effect.mapError(toUnavailable))
  return yield* Effect.forEach(rows, (row) => decodeRule(row).pipe(Effect.mapError(toCorrupt)), {
    concurrency: 1,
  })
})

export const updateRule = Effect.fn("alerts.updateRule")(function* (
  db: Queryable,
  projectId: string,
  ruleId: string,
  input: UpdateRuleInput,
) {
  const condition = yield* encodeCondition(input.condition).pipe(Effect.mapError(toCorrupt))
  const actions = yield* Effect.forEach(
    input.actions,
    (action) => Schema.encodeEffect(AlertActionSchema)(action).pipe(Effect.mapError(toCorrupt)),
    { concurrency: 1 },
  )
  const rows = yield* db
    .update(alertRules)
    .set({
      name: input.name,
      condition,
      throttleSeconds: input.throttleSeconds,
      enabled: input.enabled,
      actions,
    })
    .where(and(eq(alertRules.projectId, projectId), eq(alertRules.id, ruleId)))
    .returning()
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some(yield* decodeRule(row).pipe(Effect.mapError(toCorrupt)))
})

export const deleteRule = Effect.fn("alerts.deleteRule")(function* (
  db: Queryable,
  projectId: string,
  ruleId: string,
) {
  const rows = yield* db
    .delete(alertRules)
    .where(and(eq(alertRules.projectId, projectId), eq(alertRules.id, ruleId)))
    .returning({ id: alertRules.id })
    .pipe(Effect.mapError(toUnavailable))
  return rows.length > 0
})

export const stats = Effect.fn("alerts.stats")(function* (db: Queryable, projectId: string) {
  const rows = yield* db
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
    .pipe(Effect.mapError(toUnavailable))
  const result = new Map<AlertRuleId, RuleStats>()
  for (const row of rows) {
    const ruleId = decodeRuleId(row.ruleId)
    if (Option.isSome(ruleId)) {
      result.set(ruleId.value, { hits: row.hits, lastFiredAt: Option.some(row.lastFiredAt) })
    }
  }
  return result
})

export const recentHits = Effect.fn("alerts.recentHits")(function* (
  db: Queryable,
  projectId: string,
  limit: number,
) {
  const rows = yield* db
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
    .pipe(Effect.mapError(toUnavailable))
  return yield* Effect.forEach(rows, decodeHit, { concurrency: 1 })
})

export const createRule = Effect.fn("alerts.createRule")(function* (
  db: Queryable,
  input: CreateRuleInput,
) {
  const condition = yield* encodeCondition(input.condition).pipe(Effect.mapError(toCorrupt))
  const actions = yield* Effect.forEach(
    input.actions,
    (action) => Schema.encodeEffect(AlertActionSchema)(action).pipe(Effect.mapError(toCorrupt)),
    { concurrency: 1 },
  )
  const rows = yield* db
    .insert(alertRules)
    .values({
      projectId: input.projectId,
      name: input.name,
      condition,
      throttleSeconds: input.throttleSeconds,
      enabled: input.enabled,
      actions,
    })
    .returning()
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* toUnavailable("规则写入没有返回行")
  return yield* decodeRule(row).pipe(Effect.mapError(toCorrupt))
})

export const lastFiredAt = Effect.fn("alerts.lastFiredAt")(function* (
  db: Queryable,
  ruleId: string,
  issueId: string,
) {
  const rows = yield* db
    .select({ lastFiredAt: epochOf(alertRuleStates.lastFiredAt) })
    .from(alertRuleStates)
    .where(and(eq(alertRuleStates.ruleId, ruleId), eq(alertRuleStates.issueId, issueId)))
    .limit(1)
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return Option.none<number>()
  return Option.some(row.lastFiredAt)
})

export const recordHit = Effect.fn("alerts.recordHit")(function* (db: Queryable, input: HitInput) {
  const condition = yield* encodeCondition(input.condition).pipe(Effect.mapError(toCorrupt))
  const firedAt = toDate(input.firedAt)
  const hits = yield* db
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
    .pipe(Effect.mapError(toUnavailable))
  const hit = hits[0]
  if (hit === undefined) return
  yield* enqueue(db, hit.id, {
    ruleId: input.ruleId,
    ruleName: input.ruleName,
    projectId: input.projectId,
    issueId: input.issueId,
    eventId: input.eventId,
    condition: input.condition,
    observed: input.observed,
    firedAt: input.firedAt,
    actions: input.actions,
  })
  yield* db
    .insert(alertRuleStates)
    .values({ ruleId: input.ruleId, issueId: input.issueId, lastFiredAt: firedAt })
    .onConflictDoUpdate({
      target: [alertRuleStates.ruleId, alertRuleStates.issueId],
      set: { lastFiredAt: firedAt, updatedAt: firedAt },
    })
    .pipe(Effect.mapError(toUnavailable))
})

export const postgres = Layer.succeed(
  AlertStore,
  AlertStore.of({
    rules: Effect.fn("AlertStore.rules")(function* (projectId) {
      return yield* listRules(yield* Db, projectId, true)
    }),
    allRules: Effect.fn("AlertStore.allRules")(function* (projectId) {
      return yield* listRules(yield* Db, projectId, false)
    }),
    createRule: Effect.fn("AlertStore.createRule")(function* (input) {
      return yield* createRule(yield* Db, input)
    }),
    updateRule: Effect.fn("AlertStore.updateRule")(function* (projectId, ruleId, input) {
      return yield* updateRule(yield* Db, projectId, ruleId, input)
    }),
    deleteRule: Effect.fn("AlertStore.deleteRule")(function* (projectId, ruleId) {
      return yield* deleteRule(yield* Db, projectId, ruleId)
    }),
    stats: Effect.fn("AlertStore.stats")(function* (projectId) {
      return yield* stats(yield* Db, projectId)
    }),
    recentHits: Effect.fn("AlertStore.recentHits")(function* (projectId, limit) {
      return yield* recentHits(yield* Db, projectId, limit)
    }),
    lastFiredAt: Effect.fn("AlertStore.lastFiredAt")(function* (ruleId, issueId) {
      return yield* lastFiredAt(yield* Db, ruleId, issueId)
    }),
    record: Effect.fn("AlertStore.record")(function* (input) {
      return yield* recordHit(yield* Db, input)
    }),
  }),
)
