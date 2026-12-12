import { CorruptError, UnavailableError, LeaseLostError } from "@watchpost/model"
import { Database, Db, type Queryable } from "@watchpost/postgres"
import { and, asc, eq, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import type { AlertError } from "../alert-store.ts"
import {
  NotificationOutbox,
  NotificationPayloadSchema,
  type Delivery,
  type EnqueueInput,
  type FailOptions,
} from "../notification.ts"
import { AlertActionSchema } from "../model.ts"
import { notificationOutbox } from "./schema.ts"

const isAlertError = (cause: unknown): cause is AlertError =>
  cause instanceof CorruptError ||
  cause instanceof LeaseLostError ||
  cause instanceof UnavailableError

const toUnavailable = (cause: unknown) => new UnavailableError({ cause })

const toCorrupt = (cause: unknown) => new CorruptError({ cause })

const leaseLost = (delivery: Delivery) => new LeaseLostError({ cause: delivery.id })

const ownership = (delivery: Delivery) =>
  and(
    eq(notificationOutbox.id, delivery.id),
    eq(notificationOutbox.leaseToken, delivery.token),
    eq(notificationOutbox.state, "processing"),
  )

const decodeTarget = Schema.decodeUnknownEffect(AlertActionSchema)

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
  }).pipe(Effect.mapError(toCorrupt))
  const targets = yield* Effect.forEach(
    input.actions,
    (action) => Schema.encodeEffect(AlertActionSchema)(action).pipe(Effect.mapError(toCorrupt)),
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
    .pipe(Effect.mapError(toUnavailable))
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
    .pipe(Effect.mapError(toUnavailable))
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
    .pipe(Effect.mapError(toUnavailable))
  const claimed = rows[0]
  if (claimed === undefined) return yield* toUnavailable("领取没有返回租约")
  const target = yield* decodeTarget(claimed.target).pipe(Effect.mapError(toCorrupt))
  const payload = yield* decodePayload(claimed.payload).pipe(Effect.mapError(toCorrupt))
  const token = Option.getOrElse(Option.fromNullOr(claimed.leaseToken), () => "")
  return Option.some({
    id: claimed.id,
    token,
    attempts: claimed.attempts,
    target,
    payload,
  } satisfies Delivery)
})

export const postgres = Layer.effect(
  NotificationOutbox,
  Effect.gen(function* () {
    const connection = yield* Db
    const database = yield* Database
    return NotificationOutbox.of({
      claim: Effect.fn("NotificationOutbox.claim")(function* (leaseSeconds) {
        return yield* database
          .transaction(
            Effect.gen(function* () {
              return yield* claimNext(yield* Db, leaseSeconds)
            }),
          )
          .pipe(
            Effect.mapError((cause: unknown) =>
              isAlertError(cause) ? cause : toUnavailable(cause),
            ),
          )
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
          .pipe(Effect.mapError(toUnavailable))
        if (rows.length === 0) return yield* leaseLost(delivery)
        return yield* Effect.void
      }),
      fail: Effect.fn("NotificationOutbox.fail")(function* (
        delivery: Delivery,
        options: FailOptions,
      ) {
        const rows = yield* connection
          .update(notificationOutbox)
          .set({
            state: Option.isNone(options.retryAfter) ? "failed" : "pending",
            availableAt: Option.match(options.retryAfter, {
              onNone: () => sql`now()`,
              onSome: (seconds) => sql`now() + ${seconds} * interval '1 second'`,
            }),
            leaseToken: null,
            leaseUntil: null,
            lastError: options.reason,
          })
          .where(ownership(delivery))
          .returning({ id: notificationOutbox.id })
          .pipe(Effect.mapError(toUnavailable))
        if (rows.length === 0) return yield* leaseLost(delivery)
        return yield* Effect.void
      }),
    })
  }),
)
