import { atDatabase, decodeRow } from "@watchpost/postgres"
import { EffectSqlAdapter } from "better-auth-effect"
import { Effect, Layer, Option, Schema } from "effect"
import { SqlClient } from "effect/sql"

import { Identity, PasswordResetNotifier } from "../service.ts"
import { createAuth, type AuthConfig } from "./auth.ts"

const decodeSession = decodeRow(
  Schema.Struct({
    session: Schema.Struct({
      userId: Schema.String,
      activeOrganizationId: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
    user: Schema.Struct({ email: Schema.String }),
  }),
)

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
