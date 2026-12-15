import { atDecode, atDatabase } from "@watchpost/postgres"
import { EffectSqlAdapter } from "better-auth-effect"
import { Effect, Layer, Option, Schema } from "effect"
import { SqlClient } from "effect/sql"

import { createAuth, type AuthConfig } from "./auth.ts"
import { PasswordResetNotifier } from "./password-reset.ts"
import { Identity } from "./service.ts"

const SessionResponseSchema = Schema.Struct({
  session: Schema.Struct({
    userId: Schema.String,
    activeOrganizationId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  user: Schema.Struct({ email: Schema.String }),
})

export const identityLayer = (config: AuthConfig) =>
  Layer.effect(
    Identity,
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient
      const notifier = yield* PasswordResetNotifier
      const context = yield* Effect.context()
      const database = yield* EffectSqlAdapter.make().pipe(atDatabase)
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
            atDatabase,
          )
          if (result === null) return Option.none()
          const decoded = yield* decodeSession(result).pipe(atDecode)
          return Option.some({
            userId: decoded.session.userId,
            email: decoded.user.email,
            activeOrganizationId: Option.fromNullishOr(decoded.session.activeOrganizationId),
          })
        }),
        handler: Effect.fn("Identity.handler")(function* (request) {
          return yield* inClient(bound.handler(request)).pipe(atDatabase)
        }),
      })
    }),
  )
