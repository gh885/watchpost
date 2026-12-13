import { CorruptError, UnauthenticatedError, UnavailableError, withCause } from "@watchpost/model"
import { Db, epochMillis } from "@watchpost/postgres"
import { eq, sql } from "drizzle-orm"
import { Clock, Effect, Layer, Option, Schema } from "effect"
import { Digest } from "effect/crypto"
import { AuthScopeSchema } from "../scope.ts"
import { TokenAccessSchema, TokenStore } from "../token.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

const unauthorized = () => new UnauthenticatedError()

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

const tokenRow = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  userId: Schema.OptionFromNullOr(Schema.String),
  organizationId: Schema.OptionFromNullOr(Schema.String.check(Schema.isUUID())),
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(Schema.String),
  expiresAt: Schema.OptionFromNullOr(epochMillis),
  enabled: Schema.Boolean,
})

const subject = (row: typeof tokenRow.Type) =>
  Option.match(row.userId, {
    onSome: (userId) => Effect.succeed({ kind: "user" as const, userId }),
    onNone: () =>
      Option.match(row.organizationId, {
        onSome: (organizationId) =>
          Effect.succeed({ kind: "organization" as const, organizationId }),
        onNone: () => Effect.fail(withCause(new CorruptError(), "token 没有主体")),
      }),
  })

export const tokenStore = Layer.effect(
  TokenStore,
  Effect.gen(function* () {
    const db = yield* Db
    const digest = yield* Digest.Digest

    return TokenStore.of({
      authorize: Effect.fn("TokenStore.authorize")(function* (token) {
        if (token === "") return yield* unauthorized()
        const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
        const rows = yield* db
          .select({
            id: authTokens.id,
            userId: authTokens.userId,
            organizationId: authTokens.organizationId,
            scopes: authTokens.scopes,
            projectIds: sql<
              string[]
            >`coalesce(array_agg(${authTokenProjects.projectId}) filter (where ${authTokenProjects.projectId} is not null), '{}')`,
            expiresAt: authTokens.expiresAt,
            enabled: authTokens.enabled,
          })
          .from(authTokens)
          .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
          .where(eq(authTokens.tokenHash, hash))
          .groupBy(authTokens.id)
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const candidate = rows[0]
        if (candidate === undefined) return yield* unauthorized()
        const row = yield* Schema.decodeEffect(tokenRow)(candidate).pipe(Effect.mapError(corrupt))
        if (!row.enabled) return yield* unauthorized()
        const now = yield* Clock.currentTimeMillis
        const expired = Option.match(row.expiresAt, {
          onNone: () => false,
          onSome: (expiresAt) => expiresAt <= now,
        })
        if (expired) return yield* unauthorized()
        return yield* Schema.decodeEffect(TokenAccessSchema)({
          tokenId: row.id,
          subject: yield* subject(row),
          scopes: row.scopes,
          projectIds: row.projectIds,
        }).pipe(Effect.mapError(corrupt))
      }),
    })
  }),
)
