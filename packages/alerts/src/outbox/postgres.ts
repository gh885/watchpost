import { CorruptError, UnavailableError } from "@watchpost/failure"
import { IssueIdSchema } from "@watchpost/issues"
import { Database, Db, atDatabase, atDecode, epochOf, type Queryable } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { and, asc, desc, eq, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { AlertActionSchema, AlertRuleIdSchema, DeliveryStateSchema } from "../rule/model.ts"
import { alertHits, alertRules } from "../rule/tables.ts"
import { NotificationPayloadSchema } from "./model.ts"
import {
  NotificationOutbox,
  type Delivery,
  type DeliveryQuery,
  type DeliveryRecord,
  type EnqueueInput,
  type FailOptions,
} from "./service.ts"
import { notificationOutbox } from "./tables.ts"

const ownership = (delivery: Delivery) =>
  and(
    eq(notificationOutbox.id, delivery.id),
    eq(notificationOutbox.leaseToken, delivery.token),
    eq(notificationOutbox.state, "processing"),
  )

const decodeTarget = Schema.decodeUnknownEffect(AlertActionSchema)

const decodeProjectId = Schema.decodeUnknownOption(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownOption(IssueIdSchema)
const decodeRuleId = Schema.decodeUnknownOption(AlertRuleIdSchema)
const decodeState = Schema.decodeUnknownOption(DeliveryStateSchema)

const deliveryColumns = {
  id: notificationOutbox.id,
  ruleId: notificationOutbox.ruleId,
  ruleName: alertRules.name,
  hitId: notificationOutbox.hitId,
  projectId: alertHits.projectId,
  issueId: alertHits.issueId,
  target: notificationOutbox.target,
  state: notificationOutbox.state,
  attempts: notificationOutbox.attempts,
  lastError: notificationOutbox.lastError,
  availableAt: epochOf(notificationOutbox.availableAt),
  createdAt: epochOf(notificationOutbox.createdAt),
  deliveredAt: sql<
    number | null
  >`extract(epoch from ${notificationOutbox.deliveredAt})::double precision`.mapWith(
    (value: number | null) => value,
  ),
}

type DeliveryRow = {
  readonly id: string
  readonly ruleId: string
  readonly ruleName: string
  readonly hitId: string
  readonly projectId: string
  readonly issueId: string
  readonly target: unknown
  readonly state: string
  readonly attempts: number
  readonly lastError: string | null
  readonly availableAt: number
  readonly createdAt: number
  readonly deliveredAt: number | null
}

const decodeDelivery = Effect.fn("alerts.decodeDelivery")(function* (row: DeliveryRow) {
  const ruleId = decodeRuleId(row.ruleId)
  const projectId = decodeProjectId(row.projectId)
  const issueId = decodeIssueId(row.issueId)
  const state = decodeState(row.state)
  if (Option.isNone(ruleId))
    return yield* new CorruptError({ reason: `非法规则 id: ${row.ruleId}` })
  if (Option.isNone(projectId))
    return yield* new CorruptError({ reason: `非法项目 id: ${row.projectId}` })
  if (Option.isNone(issueId))
    return yield* new CorruptError({ reason: `非法 issue id: ${row.issueId}` })
  if (Option.isNone(state)) return yield* new CorruptError({ reason: `非法投递状态: ${row.state}` })
  const target = yield* decodeTarget(row.target).pipe(atDecode)
  return {
    id: row.id,
    ruleId: ruleId.value,
    ruleName: row.ruleName,
    hitId: row.hitId,
    projectId: projectId.value,
    issueId: issueId.value,
    target,
    state: state.value,
    attempts: row.attempts,
    lastError: Option.fromNullOr(row.lastError),
    availableAt: row.availableAt,
    createdAt: row.createdAt,
    deliveredAt: Option.fromNullOr(row.deliveredAt),
  } satisfies DeliveryRecord
})

const decodePayload = Schema.decodeUnknownEffect(NotificationPayloadSchema)

export const enqueue = Effect.fn("alerts.enqueue")(function* (
  db: Queryable,
  hitId: string,
  input: EnqueueInput,
) {
  if (input.actions.length === 0) return
  const payload = yield* Schema.encodeEffect(NotificationPayloadSchema)({
    version: 1,
    rule: { id: input.ruleId, name: input.ruleName },
    project_id: input.projectId,
    issue_id: input.issueId,
    event_id: input.eventId,
    condition: input.condition,
    observed: input.observed,
    fired_at: input.firedAt,
  }).pipe(atDecode)
  const targets = yield* Effect.forEach(
    input.actions,
    (action) => Schema.encodeEffect(AlertActionSchema)(action).pipe(atDecode),
    { concurrency: 1 },
  )
  yield* db
    .insert(notificationOutbox)
    .values(
      targets.map((target, actionIndex) => ({
        ruleId: input.ruleId,
        hitId,
        actionIndex,
        target,
        payload,
      })),
    )
    .onConflictDoNothing({
      target: [notificationOutbox.hitId, notificationOutbox.actionIndex],
    })
    .pipe(atDatabase)
})

const deliveriesOf = Effect.fn("alerts.deliveries")(function* (
  db: Queryable,
  projectId: ProjectId,
  query: DeliveryQuery,
) {
  const rows = yield* db
    .select(deliveryColumns)
    .from(notificationOutbox)
    .innerJoin(alertHits, eq(alertHits.id, notificationOutbox.hitId))
    .innerJoin(alertRules, eq(alertRules.id, notificationOutbox.ruleId))
    .where(
      Option.isNone(query.state)
        ? eq(alertHits.projectId, projectId)
        : and(eq(alertHits.projectId, projectId), eq(notificationOutbox.state, query.state.value)),
    )
    .orderBy(desc(notificationOutbox.createdAt), desc(notificationOutbox.id))
    .limit(query.limit)
    .pipe(atDatabase)
  return yield* Effect.forEach(rows, decodeDelivery, { concurrency: 1 })
})

const retryDelivery = Effect.fn("alerts.retryDelivery")(function* (
  db: Queryable,
  projectId: ProjectId,
  deliveryId: string,
) {
  const updated = yield* db
    .update(notificationOutbox)
    .set({
      state: "pending",
      attempts: 0,
      availableAt: sql`now()`,
      lastError: null,
      leaseToken: null,
      leaseUntil: null,
    })
    .where(
      and(
        eq(notificationOutbox.id, deliveryId),
        eq(notificationOutbox.state, "failed"),
        sql`exists (select 1 from ${alertHits} where ${alertHits.id} = ${notificationOutbox.hitId} and ${alertHits.projectId} = ${projectId})`,
      ),
    )
    .returning({ id: notificationOutbox.id })
    .pipe(atDatabase)
  if (updated.length === 0) return Option.none()
  const rows = yield* db
    .select(deliveryColumns)
    .from(notificationOutbox)
    .innerJoin(alertHits, eq(alertHits.id, notificationOutbox.hitId))
    .innerJoin(alertRules, eq(alertRules.id, notificationOutbox.ruleId))
    .where(eq(notificationOutbox.id, deliveryId))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some(yield* decodeDelivery(row))
})

const claimNext = Effect.fn("NotificationOutbox.claimNext")(function* (
  db: Queryable,
  leaseSeconds: number,
) {
  const candidates = yield* db
    .select({ id: notificationOutbox.id })
    .from(notificationOutbox)
    .where(
      or(
        and(
          eq(notificationOutbox.state, "pending"),
          lte(notificationOutbox.availableAt, sql`now()`),
        ),
        and(
          eq(notificationOutbox.state, "processing"),
          lte(notificationOutbox.leaseUntil, sql`now()`),
        ),
      ),
    )
    .orderBy(asc(notificationOutbox.availableAt), asc(notificationOutbox.id))
    .limit(1)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)
  const candidate = candidates[0]
  if (candidate === undefined) return Option.none()
  const rows = yield* db
    .update(notificationOutbox)
    .set({
      state: "processing",
      attempts: sql`${notificationOutbox.attempts} + 1`,
      leaseToken: sql`gen_random_uuid()`,
      leaseUntil: sql`now() + ${leaseSeconds} * interval '1 second'`,
    })
    .where(eq(notificationOutbox.id, candidate.id))
    .returning()
    .pipe(atDatabase)
  const claimed = rows[0]
  if (claimed === undefined) return yield* new UnavailableError({ reason: "领取没有返回租约" })
  const target = yield* decodeTarget(claimed.target).pipe(atDecode)
  const payload = yield* decodePayload(claimed.payload).pipe(atDecode)
  const token = claimed.leaseToken ?? ""
  return Option.some({
    id: claimed.id,
    token,
    attempts: claimed.attempts,
    target,
    payload,
  } satisfies Delivery)
})

export const notificationOutboxLayer = Layer.effect(
  NotificationOutbox,
  Effect.gen(function* () {
    const connection = yield* Db
    const database = yield* Database
    return NotificationOutbox.of({
      claim: Effect.fn("NotificationOutbox.claim")(function* (leaseSeconds) {
        return yield* database.transaction(
          Effect.gen(function* () {
            return yield* claimNext(yield* Db, leaseSeconds)
          }),
        )
      }),
      deliveries: Effect.fn("NotificationOutbox.deliveries")(function* (projectId, query) {
        return yield* deliveriesOf(yield* Db, projectId, query)
      }),
      retry: Effect.fn("NotificationOutbox.retry")(function* (projectId, deliveryId) {
        return yield* retryDelivery(yield* Db, projectId, deliveryId)
      }),
      complete: Effect.fn("NotificationOutbox.complete")(function* (delivery) {
        const db = yield* Db
        const rows = yield* db
          .update(notificationOutbox)
          .set({
            state: "delivered",
            leaseToken: null,
            leaseUntil: null,
            lastError: null,
            deliveredAt: sql`now()`,
          })
          .where(and(ownership(delivery), sql`${notificationOutbox.leaseUntil} > now()`))
          .returning({ id: notificationOutbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
      fail: Effect.fn("NotificationOutbox.fail")(function* (
        delivery: Delivery,
        options: FailOptions,
      ) {
        const rows = yield* connection
          .update(notificationOutbox)
          .set({
            ...Option.match(options.retryAfter, {
              onNone: () => ({ state: "failed" as const, availableAt: sql`now()` }),
              onSome: (seconds) => ({
                state: "pending" as const,
                availableAt: sql`now() + ${seconds} * interval '1 second'`,
              }),
            }),
            leaseToken: null,
            leaseUntil: null,
            lastError: options.reason,
          })
          .where(ownership(delivery))
          .returning({ id: notificationOutbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
      exhaust: Effect.fn("NotificationOutbox.exhaust")(function* (delivery: Delivery) {
        const rows = yield* connection
          .update(notificationOutbox)
          .set({ state: "failed", leaseToken: null, leaseUntil: null })
          .where(ownership(delivery))
          .returning({ id: notificationOutbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
    })
  }),
)
