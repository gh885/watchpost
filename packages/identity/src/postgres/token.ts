import { Db } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { Clock, Effect, Layer, Schema } from "effect"
import { Digest } from "effect/crypto"
import { TokenAccessSchema, TokenError, TokenStore } from "../token.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

const unauthorized = () => new TokenError({ code: "Unauthenticated", cause: undefined })

const unavailable = (cause: unknown) => new TokenError({ code: "Unavailable", cause })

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
        const row = rows[0]
        if (row === undefined || !row.enabled) return yield* unauthorized()
        const now = yield* Clock.currentTimeMillis
        if (row.expiresAt !== null && row.expiresAt.getTime() <= now) return yield* unauthorized()
        const projects = yield* db
          .select({ projectId: authTokenProjects.projectId })
          .from(authTokenProjects)
          .where(eq(authTokenProjects.tokenId, row.id))
          .pipe(Effect.mapError(unavailable))
        const subject =
          row.userId !== null
            ? { kind: "user" as const, userId: row.userId }
            : { kind: "organization" as const, organizationId: row.organizationId ?? "" }
        return yield* Schema.decodeEffect(TokenAccessSchema)({
          tokenId: row.id,
          subject,
          scopes: row.scopes,
          projectIds: projects.map((project) => project.projectId),
        }).pipe(Effect.mapError((cause) => new TokenError({ code: "Corrupt", cause })))
      }),
    })
  }),
)
