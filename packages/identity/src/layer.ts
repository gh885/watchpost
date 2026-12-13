import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import { EffectSqlAdapter } from "better-auth-effect"
import { Effect, Layer, Option, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { createAuth, type AuthConfig } from "./auth.ts"
import { Identity } from "./identity.ts"

const SessionResponseSchema = Schema.Struct({
  session: Schema.Struct({
    userId: Schema.String,
    activeOrganizationId: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  user: Schema.Struct({ email: Schema.String }),
})

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

export const live = (config: AuthConfig) =>
  Layer.effect(
    Identity,
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient
      const database = yield* EffectSqlAdapter.make().pipe(Effect.mapError(unavailable))
      const bound = EffectSqlAdapter.bind(createAuth(database, config))
      const inClient = Effect.provideService(SqlClient.SqlClient, client)
      const decodeSession = Schema.decodeUnknownEffect(SessionResponseSchema)

      return Identity.of({
        session: Effect.fn("Identity.session")(function* (headers) {
          const result = yield* inClient(bound.use((api) => api.getSession({ headers }))).pipe(
            Effect.mapError(unavailable),
          )
          if (result === null) return Option.none()
          const decoded = yield* decodeSession(result).pipe(Effect.mapError(corrupt))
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
          return yield* inClient(bound.handler(request)).pipe(Effect.mapError(unavailable))
        }),
      })
    }),
  )
