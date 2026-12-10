import { Db, epochMillis } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { Clock, Effect, Layer, Option, Schema } from "effect"
import { Digest } from "effect/crypto"
import { AuthScopeSchema } from "../scope.ts"
import { TokenAccessSchema, TokenError, TokenStore } from "../token.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

const unauthorized = () => new TokenError({ code: "Unauthenticated", cause: undefined })

const unavailable = (cause: unknown) => new TokenError({ code: "Unavailable", cause })

const corrupt = (cause: unknown) => new TokenError({ code: "Corrupt", cause })

const tokenRow = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  userId: Schema.OptionFromNullOr(Schema.String),
  organizationId: Schema.OptionFromNullOr(Schema.String.check(Schema.isUUID())),
  scopes: Schema.Array(AuthScopeSchema),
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
        onNone: () => Effect.fail(new TokenError({ code: "Corrupt", cause: "token 没有主体" })),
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
            expiresAt: authTokens.expiresAt,
            enabled: authTokens.enabled,
          })
          .from(authTokens)
          .where(eq(authTokens.tokenHash, hash))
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
        const projects = yield* db
          .select({ projectId: authTokenProjects.projectId })
          .from(authTokenProjects)
          .where(eq(authTokenProjects.tokenId, row.id))
          .pipe(Effect.mapError(unavailable))
        return yield* Schema.decodeEffect(TokenAccessSchema)({
          tokenId: row.id,
          subject: yield* subject(row),
          scopes: row.scopes,
          projectIds: projects.map((project) => project.projectId),
        }).pipe(Effect.mapError(corrupt))
      }),
    })
  }),
)
