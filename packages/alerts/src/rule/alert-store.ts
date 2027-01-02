import { type CorruptError, UnavailableError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  decodeFirst,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
} from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, count, desc, eq, inArray, lt, ne, notExists, sql, type SQL } from "drizzle-orm"
import { Context, Effect, Option, Layer, Schema } from "effect"

import { enqueue } from "../outbox/enqueue.ts"
import { notificationOutbox } from "../outbox/schema.ts"
import {
  encodeHitInsert,
  encodeRuleInsert,
  encodeRuleStateInsert,
  encodeRuleUpdate,
} from "./codecs.ts"
import { isThrottled } from "./engine.ts"
import {
  AlertHitSchema,
  type AlertHit,
  type AlertRule,
  type AlertRuleId,
  AlertRuleIdSchema,
  AlertRuleSchema,
  ruleIssueKey,
} from "./model.ts"
import { alertHits, alertRuleStates, alertRules } from "./schema.ts"

export type AlertError = CorruptError | UnavailableError
export type AlertStoreError = AlertError

export type UpdateRuleInput = Pick<
  AlertRule,
  "name" | "environment" | "condition" | "enabled" | "actions" | "throttleSeconds"
>

export type CreateRuleInput = UpdateRuleInput & { readonly projectId: ProjectId }

export type RuleStats = {
  readonly hits: number
  readonly lastFiredAt: Option.Option<number>
}

export type RuleIssuePair = Pick<HitInput, "ruleId" | "issueId">

export type HitInput = Omit<AlertHit, "id"> &
  Pick<UpdateRuleInput, "actions" | "environment" | "condition">

const ruleSelection = {
  id: alertRules.id,
  projectId: alertRules.projectId,
  name: alertRules.name,
  environment: alertRules.environment,
  condition: alertRules.condition,
  throttleSeconds: alertRules.throttleSeconds,
  enabled: alertRules.enabled,
  actions: alertRules.actions,
  createdAt: epochOf(alertRules.createdAt),
}

const decodeRule = decodeRow(AlertRuleSchema)
const decodeRuleFirst = decodeFirst(AlertRuleSchema)
const decodeRules = decodeRows(AlertRuleSchema)
const decodeHits = decodeRows(AlertHitSchema)
const decodeRuleId = Schema.decodeUnknownOption(AlertRuleIdSchema)

const ruleTarget = (projectId: ProjectId, ruleId: AlertRuleId) =>
  and(eq(alertRules.projectId, projectId), eq(alertRules.id, ruleId))

const ruleOrder = [desc(alertRules.createdAt), desc(alertRules.id)]

const cancelNotifications = Effect.fnUntraced(function* (target: SQL) {
  const db = yield* TxDb
  yield* db
    .delete(notificationOutbox)
    .where(and(target, ne(notificationOutbox.state, "delivered")))
    .pipe(atDatabase)
})

export const stopProjectAlerts = Effect.fn("alerts.stopProject")(function* (projectId: ProjectId) {
  const db = yield* TxDb
  const target = eq(alertRules.projectId, projectId)
  const rules = () => db.select({ id: alertRules.id }).from(alertRules).where(target)
  const locked = rules()
    .orderBy(...ruleOrder)
    .for("update")
    .as("locked_rules")
  yield* db.select({ count: count() }).from(locked).pipe(atDatabase)
  yield* db
    .update(alertRules)
    .set({ enabled: false })
    .where(and(target, eq(alertRules.enabled, true)))
    .pipe(atDatabase)
  yield* cancelNotifications(inArray(notificationOutbox.ruleId, rules()))
})

const listRules = (name: string, onlyEnabled: boolean) =>
  Effect.fn(name)(function* (projectId: ProjectId) {
    const db = yield* Db
    return yield* db
      .select(ruleSelection)
      .from(alertRules)
      .where(
        and(
          eq(alertRules.projectId, projectId),
          onlyEnabled ? eq(alertRules.enabled, true) : undefined,
        ),
      )
      .orderBy(...ruleOrder)
      .pipe(atDatabase, Effect.flatMap(decodeRules))
  })

/** @effect-expect-leaking Db */
export class AlertStore extends Context.Service<
  AlertStore,
  {
    readonly rules: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly AlertRule[], AlertStoreError, Db>
    readonly rulesForProjects: (
      projectIds: readonly ProjectId[],
    ) => Effect.Effect<ReadonlyMap<ProjectId, readonly AlertRule[]>, AlertStoreError, TxDb>
    readonly allRules: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly AlertRule[], AlertStoreError, Db>
    readonly createRule: (input: CreateRuleInput) => Effect.Effect<AlertRule, AlertStoreError, Db>
    readonly updateRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
      input: UpdateRuleInput,
    ) => Effect.Effect<Option.Option<AlertRule>, AlertStoreError, Db>
    readonly deleteRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
    ) => Effect.Effect<Option.Option<AlertRule>, AlertStoreError, TxDb>
    readonly stats: (
      projectId: ProjectId,
    ) => Effect.Effect<ReadonlyMap<AlertRuleId, RuleStats>, AlertStoreError, Db>
    readonly recentHits: (
      projectId: ProjectId,
      limit: number,
    ) => Effect.Effect<readonly AlertHit[], AlertStoreError, Db>
    readonly lastFiredAt: (
      ruleId: AlertRuleId,
      issueId: IssueId,
    ) => Effect.Effect<Option.Option<number>, AlertStoreError, Db>
    readonly lastFiredAtBatch: (
      pairs: readonly RuleIssuePair[],
    ) => Effect.Effect<ReadonlyMap<string, number>, AlertStoreError, Db>
    readonly record: (input: HitInput) => Effect.Effect<boolean, AlertStoreError, TxDb>
    readonly pruneHits: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<number, AlertStoreError, Db>
  }
>()("watchpost/alerts/AlertStore") {
  static readonly layer = Layer.succeed(
    AlertStore,
    AlertStore.of({
      rules: listRules("AlertStore.rules", true),
      rulesForProjects: Effect.fn("AlertStore.rulesForProjects")(function* (projectIds) {
        const unique = [...new Set(projectIds)]
        const grouped = new Map<ProjectId, AlertRule[]>()
        if (unique.length === 0) return grouped
        const db = yield* TxDb
        const rows = yield* db
          .select(ruleSelection)
          .from(alertRules)
          .where(and(inArray(alertRules.projectId, unique), eq(alertRules.enabled, true)))
          .orderBy(...ruleOrder)
          .for("share")
          .pipe(atDatabase, Effect.flatMap(decodeRules))
        for (const rule of rows) {
          const list = grouped.get(rule.projectId)
          if (list !== undefined) list.push(rule)
          else grouped.set(rule.projectId, [rule])
        }
        return grouped
      }),
      allRules: listRules("AlertStore.allRules", false),
      createRule: Effect.fn("AlertStore.createRule")(function* (input) {
        const db = yield* Db
        const values = yield* encodeRuleInsert(input).pipe(atDecode)
        const [row] = yield* db
          .insert(alertRules)
          .values(values)
          .returning(ruleSelection)
          .pipe(atDatabase)
        if (row === undefined) return yield* new UnavailableError({ reason: "规则写入没有返回行" })
        return yield* decodeRule(row)
      }),
      updateRule: Effect.fn("AlertStore.updateRule")(function* (projectId, ruleId, input) {
        const db = yield* Db
        const patch = yield* encodeRuleUpdate(input).pipe(atDecode)
        return yield* db
          .update(alertRules)
          .set(patch)
          .where(ruleTarget(projectId, ruleId))
          .returning(ruleSelection)
          .pipe(atDatabase, Effect.flatMap(decodeRuleFirst))
      }),
      deleteRule: Effect.fn("AlertStore.deleteRule")(function* (projectId, ruleId) {
        const db = yield* TxDb
        const removed = yield* db
          .delete(alertRules)
          .where(ruleTarget(projectId, ruleId))
          .returning(ruleSelection)
          .pipe(atDatabase, Effect.flatMap(decodeRuleFirst))
        if (Option.isNone(removed)) return removed
        yield* cancelNotifications(eq(notificationOutbox.ruleId, ruleId))
        return removed
      }),
      stats: Effect.fn("AlertStore.stats")(function* (projectId) {
        const db = yield* Db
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
          .pipe(atDatabase)
        const result = new Map<AlertRuleId, RuleStats>()
        for (const row of rows) {
          const ruleId = decodeRuleId(row.ruleId)
          if (Option.isSome(ruleId)) {
            result.set(ruleId.value, { hits: row.hits, lastFiredAt: Option.some(row.lastFiredAt) })
          }
        }
        return result
      }),
      recentHits: Effect.fn("AlertStore.recentHits")(function* (projectId, limit) {
        const db = yield* Db
        return yield* db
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
          .pipe(atDatabase, Effect.flatMap(decodeHits))
      }),
      lastFiredAt: Effect.fn("AlertStore.lastFiredAt")(function* (ruleId, issueId) {
        const db = yield* Db
        const [row] = yield* db
          .select({ lastFiredAt: epochOf(alertRuleStates.lastFiredAt) })
          .from(alertRuleStates)
          .where(and(eq(alertRuleStates.ruleId, ruleId), eq(alertRuleStates.issueId, issueId)))
          .limit(1)
          .pipe(atDatabase)
        return Option.fromUndefinedOr(row?.lastFiredAt)
      }),
      lastFiredAtBatch: Effect.fn("AlertStore.lastFiredAtBatch")(function* (pairs) {
        const unique = new Map<string, RuleIssuePair>()
        for (const pair of pairs) unique.set(ruleIssueKey(pair.ruleId, pair.issueId), pair)
        const result = new Map<string, number>()
        if (unique.size === 0) return result
        const tuples = sql.join(
          [...unique.values()].map((pair) => sql`(${pair.ruleId}::uuid, ${pair.issueId}::uuid)`),
          sql`, `,
        )
        const db = yield* Db
        const rows = yield* db
          .select({
            ruleId: alertRuleStates.ruleId,
            issueId: alertRuleStates.issueId,
            lastFiredAt: epochOf(alertRuleStates.lastFiredAt),
          })
          .from(alertRuleStates)
          .where(sql`(${alertRuleStates.ruleId}, ${alertRuleStates.issueId}) in (${tuples})`)
          .pipe(atDatabase)
        for (const row of rows) {
          result.set(ruleIssueKey(row.ruleId, row.issueId), row.lastFiredAt)
        }
        return result
      }),
      record: Effect.fn("AlertStore.record")(function* (input) {
        const db = yield* TxDb
        yield* db
          .execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`alert:${input.ruleId}:${input.issueId}`}, 0))`,
          )
          .pipe(atDatabase)
        const [state] = yield* db
          .select({
            throttleSeconds: alertRules.throttleSeconds,
            lastFiredAt: alertRuleStates.lastFiredAt,
          })
          .from(alertRules)
          .leftJoin(
            alertRuleStates,
            and(
              eq(alertRuleStates.ruleId, alertRules.id),
              eq(alertRuleStates.issueId, input.issueId),
            ),
          )
          .where(and(ruleTarget(input.projectId, input.ruleId), eq(alertRules.enabled, true)))
          .for("share", { of: alertRules })
          .pipe(
            atDatabase,
            Effect.flatMap(
              decodeRows(
                Schema.Struct({
                  throttleSeconds: Schema.Int,
                  lastFiredAt: Schema.OptionFromNullOr(Schema.Date),
                }),
              ),
            ),
          )
        if (
          state === undefined ||
          isThrottled(
            Option.map(state.lastFiredAt, (value) => value.getTime() / 1000),
            state.throttleSeconds,
            input.firedAt,
          )
        )
          return false
        const values = yield* encodeHitInsert({
          ruleId: input.ruleId,
          projectId: input.projectId,
          issueId: input.issueId,
          eventId: input.eventId,
          condition: input.condition,
          observed: input.observed,
          firedAt: input.firedAt,
        }).pipe(atDecode)
        const [hit] = yield* db
          .insert(alertHits)
          .values(values)
          .onConflictDoNothing({ target: [alertHits.ruleId, alertHits.issueId, alertHits.eventId] })
          .returning({ id: alertHits.id })
          .pipe(atDatabase)
        if (hit === undefined) return false
        yield* enqueue(db, hit.id, input)
        const stateValues = yield* encodeRuleStateInsert({
          ruleId: input.ruleId,
          issueId: input.issueId,
          lastFiredAt: input.firedAt,
        }).pipe(atDecode)
        yield* db
          .insert(alertRuleStates)
          .values(stateValues)
          .onConflictDoUpdate({
            target: [alertRuleStates.ruleId, alertRuleStates.issueId],
            set: { lastFiredAt: stateValues.lastFiredAt, updatedAt: stateValues.lastFiredAt },
          })
          .pipe(atDatabase)
        return true
      }),
      pruneHits: Effect.fn("AlertStore.pruneHits")(function* (before, batchSize) {
        const db = yield* Db
        return yield* deleteInBatches(
          db,
          alertHits,
          sql`${lt(alertHits.firedAt, before)} and ${notExists(
            db
              .select({ one: sql`1` })
              .from(notificationOutbox)
              .where(eq(notificationOutbox.hitId, alertHits.id)),
          )}`,
          batchSize,
        )
      }),
    }),
  )
}
