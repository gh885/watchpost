import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"
import { atDatabase, decodeRow } from "@watchpost/postgres"
import { Cause, Context, Effect, Fiber, Layer, Option, Queue, Schema } from "effect"
import { SqlClient } from "effect/sql"

import { bindAuth, type AuthConfig } from "./auth.ts"
import type { Session } from "./model.ts"
import { PasswordResetNotifier, type PasswordResetInput } from "./password-reset-notifier.ts"

const decodeSession = decodeRow(
  Schema.Struct({
    session: Schema.Struct({
      userId: Schema.String,
      activeOrganizationId: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
    user: Schema.Struct({ email: Schema.String }),
  }),
)

export type IdentityError = CorruptError | UnauthenticatedError | UnavailableError

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {
  static readonly layer = (config: AuthConfig) =>
    Layer.effect(
      Identity,
      Effect.gen(function* () {
        const client = yield* SqlClient.SqlClient
        const notifier = yield* PasswordResetNotifier
        const pending = yield* Queue.unbounded<PasswordResetInput>()
        const notify = Effect.fnUntraced(function* (input: PasswordResetInput) {
          yield* notifier.notify(input).pipe(
            Effect.catchCauseIf(
              (cause) => !Cause.hasInterrupts(cause),
              (cause) => Effect.logError("密码重置通知失败", cause),
            ),
            Effect.ignore,
          )
        })
        const worker = yield* Effect.forkScoped(
          Effect.forever(Queue.take(pending).pipe(Effect.flatMap(notify))),
        )
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            yield* Fiber.interrupt(worker)
            if ((yield* Queue.size(pending)) > 0) {
              const remaining = yield* Queue.takeAll(pending)
              yield* Effect.forEach(remaining, notify, { discard: true, concurrency: 1 })
            }
            yield* Queue.shutdown(pending)
          }),
        )
        const bound = yield* bindAuth({
          ...config,
          notifyPasswordReset: (input) => {
            Queue.offerUnsafe(pending, input)
          },
        })
        const inClient = Effect.provideService(SqlClient.SqlClient, client)

        return Identity.of({
          session: Effect.fn("Identity.session")(function* (headers) {
            const result = yield* inClient(bound.use((api) => api.getSession({ headers }))).pipe(
              atDatabase,
            )
            if (result === null) return Option.none()
            const { session, user } = yield* decodeSession(result)
            return Option.some({
              userId: session.userId,
              email: user.email,
              activeOrganizationId: Option.fromNullishOr(session.activeOrganizationId),
            })
          }),
          handler: Effect.fn("Identity.handler")(function* (request) {
            return yield* inClient(bound.handler(request)).pipe(atDatabase)
          }),
        })
      }),
    )
}
