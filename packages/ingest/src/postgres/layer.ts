import { Database, Db } from "@watchpost/postgres"
import { and, asc, eq, lte, or, sql } from "drizzle-orm"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { FailureSchema } from "@watchpost/interfaces"
import { EventPayloadSchema } from "../event-payload.ts"
import { IngestError, IngestQueue, type Delivery } from "../inbox.ts"
import { inbox } from "./schema.ts"

const unavailable = (cause: unknown) => new IngestError({ code: "Unavailable", cause })
const leaseLost = (delivery: Delivery) => new IngestError({ code: "LeaseLost", cause: delivery.id })
const ownership = (delivery: Delivery) =>
  and(
    eq(inbox.id, delivery.id),
    eq(inbox.leaseToken, delivery.token),
    eq(inbox.state, "processing"),
  )

const corrupt = (cause: unknown) => new IngestError({ code: "Corrupt", cause })

const toDate = (seconds: number): Date => DateTime.toDate(DateTime.makeUnsafe(seconds * 1000))

const encodeFailure = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))

export const postgres = Layer.effect(
  IngestQueue,
  Effect.gen(function* () {
    const connection = yield* Db
    const database = yield* Database
    const encodePayload = Schema.encodeEffect(EventPayloadSchema)
    const decodePayload = Schema.decodeEffect(EventPayloadSchema)

    return IngestQueue.of({
      insert: Effect.fn("IngestQueue.insert")(function* (payload) {
        const encoded = yield* encodePayload(payload).pipe(Effect.mapError(corrupt))
        yield* connection
          .insert(inbox)
          .values({
            projectId: payload.event.project_id,
            eventId: payload.event.event.event_id,
            payload: encoded,
            receivedAt: toDate(payload.receivedAt),
          })
          .onConflictDoNothing({ target: [inbox.projectId, inbox.eventId] })
          .pipe(Effect.mapError(unavailable))
      }),
      claim: Effect.fn("IngestQueue.claim")(function* (leaseSeconds) {
        return yield* database
          .transaction(
            Effect.gen(function* () {
              const db = yield* Db
              const candidates = yield* db
                .select({ id: inbox.id })
                .from(inbox)
                .where(
                  or(
                    and(eq(inbox.state, "pending"), lte(inbox.availableAt, sql`now()`)),
                    and(eq(inbox.state, "processing"), lte(inbox.leaseUntil, sql`now()`)),
                  ),
                )
                .orderBy(asc(inbox.availableAt), asc(inbox.id))
                .limit(1)
                .for("update", { skipLocked: true })
              const candidate = candidates[0]
              if (candidate === undefined) return Option.none()
              const rows = yield* db
                .update(inbox)
                .set({
                  state: "processing",
                  attempts: sql`${inbox.attempts} + 1`,
                  leaseToken: sql`gen_random_uuid()`,
                  leaseUntil: sql`now() + ${leaseSeconds} * interval '1 second'`,
                })
                .where(eq(inbox.id, candidate.id))
                .returning()
              const row = rows[0]
              if (row === undefined) {
                return yield* unavailable("领取没有返回租约")
              }
              const { leaseToken } = row
              if (leaseToken === null) {
                return yield* unavailable("领取没有返回租约")
              }
              const payload = yield* decodePayload(row.payload).pipe(Effect.mapError(corrupt))
              return Option.some({
                id: row.id,
                token: leaseToken,
                attempts: row.attempts,
                payload,
              })
            }),
          )
          .pipe(Effect.mapError(unavailable))
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (delivery) {
        const db = yield* Db
        const rows = yield* db
          .update(inbox)
          .set({ state: "completed", leaseToken: null, leaseUntil: null, lastError: null })
          .where(and(ownership(delivery), sql`${inbox.leaseUntil} > now()`))
          .returning({ id: inbox.id })
          .pipe(Effect.mapError(unavailable))
        if (rows.length === 0) return yield* leaseLost(delivery)
        return yield* Effect.void
      }),
      fail: Effect.fn("IngestQueue.fail")(function* (delivery, options) {
        const retry = options.retryAfter
        const lastError = yield* encodeFailure(options.failure).pipe(Effect.mapError(unavailable))
        const rows = yield* connection
          .update(inbox)
          .set({
            state: Option.isNone(retry) ? "failed" : "pending",
            availableAt: Option.match(retry, {
              onNone: () => sql`now()`,
              onSome: (seconds) => sql`now() + ${seconds} * interval '1 second'`,
            }),
            leaseToken: null,
            leaseUntil: null,
            lastError,
          })
          .where(ownership(delivery))
          .returning({ id: inbox.id })
          .pipe(Effect.mapError(unavailable))
        if (rows.length === 0) return yield* leaseLost(delivery)
        return yield* Effect.void
      }),
    })
  }),
)
