import { Database, Db } from "@watchpost/postgres"
import { and, asc, eq, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { FailureSchema } from "@watchpost/model"
import { IngestError, IngestQueue, type Delivery } from "../inbox.ts"
import { encodeInboxInsert, inbox, inboxColumns } from "./schema.ts"

const unavailable = (cause: unknown) => new IngestError({ code: "Unavailable", cause })
const leaseLost = (delivery: Delivery) => new IngestError({ code: "LeaseLost", cause: delivery.id })
const ownership = (delivery: Delivery) =>
  and(
    eq(inbox.id, delivery.id),
    eq(inbox.leaseToken, delivery.token),
    eq(inbox.state, "processing"),
  )

const corrupt = (cause: unknown) => new IngestError({ code: "Corrupt", cause })

const encodeFailure = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))

export const postgres = Layer.effect(
  IngestQueue,
  Effect.gen(function* () {
    const connection = yield* Db
    const database = yield* Database
    return IngestQueue.of({
      insert: Effect.fn("IngestQueue.insert")(function* (payload) {
        const values = yield* encodeInboxInsert({
          projectId: payload.event.project_id,
          eventId: payload.event.event.event_id,
          payload,
          receivedAt: payload.receivedAt,
        }).pipe(Effect.mapError(corrupt))
        yield* connection
          .insert(inbox)
          .values(values)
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
              const claimed = rows[0]
              if (claimed === undefined) {
                return yield* unavailable("领取没有返回租约")
              }
              const row = yield* Schema.decodeUnknownEffect(inboxColumns)(claimed).pipe(
                Effect.mapError(corrupt),
              )
              const token = yield* Effect.fromOption(row.leaseToken, () =>
                unavailable("领取没有返回租约"),
              )
              return Option.some({
                id: row.id,
                token,
                attempts: row.attempts,
                payload: row.payload,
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
