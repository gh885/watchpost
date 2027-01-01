import { CorruptError, UnauthenticatedError, type UnavailableError } from "@watchpost/failure"
import { Db, atDatabase } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { Clock, Context, Effect, Layer, Option } from "effect"
import { Digest } from "effect/crypto"

import { type TokenAccess } from "./model.ts"
import { decodeTokenAccess, decodeTokenRow, projectIdsSql } from "./projections.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

const unauthorized = () => new UnauthenticatedError()
const textEncoder = new TextEncoder()

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError, Db>
  }
>()("watchpost/identity/TokenStore") {
  static readonly layer = Layer.effect(
    TokenStore,
    Effect.gen(function* () {
      const digest = yield* Digest.Digest

      return TokenStore.of({
        authorize: Effect.fn("TokenStore.authorize")(function* (token) {
          if (token === "") return yield* unauthorized()
          const hash = yield* digest.digestHex(Digest.sha256, textEncoder.encode(token))
          const db = yield* Db
          const [candidate] = yield* db
            .select({
              id: authTokens.id,
              name: authTokens.name,
              userId: authTokens.userId,
              organizationId: authTokens.organizationId,
              scopes: authTokens.scopes,
              projectIds: projectIdsSql,
              expiresAt: authTokens.expiresAt,
              enabled: authTokens.enabled,
            })
            .from(authTokens)
            .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
            .where(eq(authTokens.tokenHash, hash))
            .groupBy(authTokens.id)
            .limit(1)
            .pipe(atDatabase)
          if (candidate === undefined) return yield* unauthorized()
          const row = yield* decodeTokenRow(candidate)
          const now = yield* Clock.currentTimeMillis
          if (!row.enabled || Option.exists(row.expiresAt, (expiresAt) => expiresAt <= now)) {
            return yield* unauthorized()
          }
          let subject: TokenAccess["subject"]
          if (Option.isSome(row.userId)) {
            subject = { kind: "user", userId: row.userId.value }
          } else if (Option.isSome(row.organizationId)) {
            subject = { kind: "organization", organizationId: row.organizationId.value }
          } else {
            return yield* new CorruptError({ reason: "token 没有主体" })
          }
          return yield* decodeTokenAccess({
            tokenId: row.id,
            name: row.name,
            subject,
            scopes: row.scopes,
            projectIds: row.projectIds,
          })
        }),
      })
    }),
  )
}
