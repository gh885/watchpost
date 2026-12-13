import { toCorrupt, toUnavailable } from "@watchpost/postgres"
import { EffectSqlAdapter } from "better-auth-effect"
import { Effect, Layer, Option, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { createAuth, type AuthConfig } from "./auth.ts"
import { Identity } from "./identity.ts"
import { PasswordResetNotifier } from "./password-reset.ts"

const SessionResponseSchema = Schema.Struct({
  session: Schema.Struct({
    userId: Schema.String,
    activeOrganizationId: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  user: Schema.Struct({ email: Schema.String }),
})

export const live = (config: AuthConfig) =>
  Layer.effect(
    Identity,
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient
      const notifier = yield* PasswordResetNotifier
      const context = yield* Effect.context()
      const database = yield* EffectSqlAdapter.make().pipe(Effect.mapError(toUnavailable))
      const bound = EffectSqlAdapter.bind(
        createAuth(database, {
          ...config,
          notifyPasswordReset: (input) => {
            Effect.runForkWith(context)(notifier.notify(input))
          },
        }),
      )
      const inClient = Effect.provideService(SqlClient.SqlClient, client)
      const decodeSession = Schema.decodeUnknownEffect(SessionResponseSchema)

      return Identity.of({
        session: Effect.fn("Identity.session")(function* (headers) {
          const result = yield* inClient(bound.use((api) => api.getSession({ headers }))).pipe(
            Effect.mapError(toUnavailable),
          )
          if (result === null) return Option.none()
          const decoded = yield* decodeSession(result).pipe(Effect.mapError(toCorrupt))
          return Option.some({
            userId: decoded.session.userId,
            email: decoded.user.email,
            activeOrganizationId:
              decoded.session.activeOrganizationId === undefined
                ? Option.none()
                : Option.fromNullOr(decoded.session.activeOrganizationId),
          })
        }),
        handler: Effect.fn("Identity.handler")(function* (request) {
          return yield* inClient(bound.handler(request)).pipe(Effect.mapError(toUnavailable))
        }),
      })
    }),
  )
