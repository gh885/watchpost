import { epochOf, epochSeconds, toDate, Db, type Queryable } from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Effect, Layer, Option, Schema, SchemaGetter } from "effect"
import {
  AlertConditionSchema,
  AlertError,
  AlertRuleSchema,
  AlertStore,
  type CreateRuleInput,
  type HitInput,
} from "../alert-store.ts"
import { alertHits, alertRuleStates, alertRules } from "./schema.ts"

const toUnavailable = (cause: unknown) => new AlertError({ code: "Unavailable", cause })

const toCorrupt = (cause: unknown) => new AlertError({ code: "Corrupt", cause })

const ruleColumns = createSelectSchema(alertRules, { createdAt: () => epochSeconds })

const ruleRow = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  name: Schema.String,
  condition: AlertConditionSchema,
  throttleSeconds: ruleColumns.fields.throttleSeconds,
  enabled: ruleColumns.fields.enabled,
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
      created_at: row.createdAt,
    })),
    encode: SchemaGetter.transform((rule: typeof AlertRuleSchema.Encoded): typeof ruleRow.Type => ({
      id: rule.id,
      projectId: rule.project_id,
      name: rule.name,
      condition: rule.condition,
      throttleSeconds: rule.throttle_seconds,
      enabled: rule.enabled,
      createdAt: rule.created_at,
    })),
  }),
)

const decodeRule = Schema.decodeUnknownEffect(alertRuleCodec)

const encodeCondition = Schema.encodeEffect(AlertConditionSchema)

export const listRules = Effect.fn("alerts.listRules")(function* (
  db: Queryable,
  projectId: string,
) {
  const rows = yield* db
    .select()
    .from(alertRules)
    .where(and(eq(alertRules.projectId, projectId), eq(alertRules.enabled, true)))
    .orderBy(desc(alertRules.createdAt), desc(alertRules.id))
    .pipe(Effect.mapError(toUnavailable))
  return yield* Effect.forEach(rows, (row) => decodeRule(row).pipe(Effect.mapError(toCorrupt)), {
    concurrency: 1,
  })
})

export const createRule = Effect.fn("alerts.createRule")(function* (
  db: Queryable,
  input: CreateRuleInput,
) {
  const condition = yield* encodeCondition(input.condition).pipe(Effect.mapError(toCorrupt))
  const rows = yield* db
    .insert(alertRules)
    .values({
      projectId: input.projectId,
      name: input.name,
      condition,
      throttleSeconds: input.throttleSeconds,
      enabled: input.enabled,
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
  yield* db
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
    .pipe(Effect.mapError(toUnavailable))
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
      return yield* listRules(yield* Db, projectId)
    }),
    createRule: Effect.fn("AlertStore.createRule")(function* (input) {
      return yield* createRule(yield* Db, input)
    }),
    lastFiredAt: Effect.fn("AlertStore.lastFiredAt")(function* (ruleId, issueId) {
      return yield* lastFiredAt(yield* Db, ruleId, issueId)
    }),
    record: Effect.fn("AlertStore.record")(function* (input) {
      return yield* recordHit(yield* Db, input)
    }),
  }),
)
