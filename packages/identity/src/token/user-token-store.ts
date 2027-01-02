import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import { Database, Db, atDatabase } from "@watchpost/postgres"
import { and, desc, eq, isNull } from "drizzle-orm"
import { Context, Effect, Layer, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { issueWith } from "./issue.ts"
import type { IssuedUserToken, TokenIssueOptions, UserToken } from "./model.ts"
import { decodeUserTokens, tokenSummarySelection } from "./projections.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

export type UserTokenError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type CreateUserTokenInput = TokenIssueOptions & {
  readonly userId: string
  readonly name: Option.Option<UserToken["name"]>
}

export class UserTokenStore extends Context.Service<
  UserTokenStore,
  {
    readonly list: (userId: string) => Effect.Effect<readonly UserToken[], UserTokenError, Db>
    readonly create: (
      input: CreateUserTokenInput,
    ) => Effect.Effect<IssuedUserToken, UserTokenError, Database>
    readonly revoke: (userId: string, tokenId: string) => Effect.Effect<boolean, UserTokenError, Db>
  }
>()("watchpost/identity/UserTokenStore") {
  static readonly layer = Layer.effect(
    UserTokenStore,
    Effect.gen(function* () {
      const digest = yield* Digest.Digest
      const random = yield* SecureRandom.SecureRandom

      return UserTokenStore.of({
        list: Effect.fn("UserTokenStore.list")(function* (userId) {
          const db = yield* Db
          return yield* db
            .select(tokenSummarySelection)
            .from(authTokens)
            .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
            .where(and(eq(authTokens.userId, userId), isNull(authTokens.organizationId)))
            .groupBy(authTokens.id)
            .orderBy(desc(authTokens.createdAt))
            .pipe(atDatabase, Effect.flatMap(decodeUserTokens))
        }),
        create: Effect.fn("UserTokenStore.create")(function* (input: CreateUserTokenInput) {
          const database = yield* Database
          return yield* issueWith(database, digest, random, {
            userId: input.userId,
            organizationId: null,
            name: Option.getOrElse(input.name, () => ""),
            scopes: input.scopes,
            projectIds: input.projectIds,
            expiresInDays: input.expiresInDays,
            requireEnabledProjects: true,
          })
        }),
        revoke: Effect.fn("UserTokenStore.revoke")(function* (userId, tokenId) {
          const db = yield* Db
          const rows = yield* db
            .delete(authTokens)
            .where(and(eq(authTokens.id, tokenId), eq(authTokens.userId, userId)))
            .returning({ id: authTokens.id })
            .pipe(atDatabase)
          return rows.length > 0
        }),
      })
    }),
  )
}
