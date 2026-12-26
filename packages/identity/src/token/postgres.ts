import {
  CorruptError,
  InvalidError,
  UnauthenticatedError,
  type UnavailableError,
} from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  decodeRow,
  decodeRows,
  epochMillis,
  epochOf,
  epochOfNullable,
} from "@watchpost/postgres"
import type { Slug } from "@watchpost/projects"
import { and, desc, eq, isNull, sql } from "drizzle-orm"
import { Clock, Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { AuthScopeSchema } from "../access/permissions.ts"
import { organizations } from "../organization/tables.ts"
import { issueWith } from "./issue.ts"
import { TokenAccessSchema, UserTokenSchema, type UserToken } from "./model.ts"
import {
  type CreateUserTokenInput,
  TokenStore,
  type UserTokenError,
  UserTokenStore,
} from "./service.ts"
import { authTokenProjects, authTokens } from "./tables.ts"

const unauthorized = () => new UnauthenticatedError()
const invalid = (reason: string) => new InvalidError({ reason })
const textEncoder = new TextEncoder()

const decodeTokenRow = decodeRow(
  Schema.Struct({
    id: Schema.String.check(Schema.isUUID()),
    name: Schema.String,
    userId: Schema.OptionFromNullOr(Schema.String),
    organizationId: Schema.OptionFromNullOr(Schema.String.check(Schema.isUUID())),
    scopes: Schema.Array(AuthScopeSchema),
    projectIds: Schema.Array(Schema.String),
    expiresAt: Schema.OptionFromNullOr(epochMillis),
    enabled: Schema.Boolean,
  }),
)
const decodeTokenAccess = decodeRow(TokenAccessSchema)
const decodeUserTokens = decodeRows(UserTokenSchema)

const projectIdsSql = sql<
  string[]
>`coalesce(array_agg(${authTokenProjects.projectId} order by ${authTokenProjects.projectId}) filter (where ${authTokenProjects.projectId} is not null), '{}')`

const tokenSummarySelection = {
  tokenId: authTokens.id,
  name: authTokens.name,
  scopes: authTokens.scopes,
  projectIds: projectIdsSql,
  expiresAt: epochOfNullable(authTokens.expiresAt),
  createdAt: epochOf(authTokens.createdAt),
}

export const tokenStoreLayer = Layer.effect(
  TokenStore,
  Effect.gen(function* () {
    const db = yield* Db
    const digest = yield* Digest.Digest

    return TokenStore.of({
      authorize: Effect.fn("TokenStore.authorize")(function* (token) {
        if (token === "") return yield* unauthorized()
        const hash = yield* digest.digestHex(Digest.sha256, textEncoder.encode(token))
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
        const subject = Option.isSome(row.userId)
          ? { kind: "user" as const, userId: row.userId.value }
          : Option.isSome(row.organizationId)
            ? { kind: "organization" as const, organizationId: row.organizationId.value }
            : yield* new CorruptError({ reason: "token 没有主体" })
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

export const userTokenStoreLayer = Layer.effect(
  UserTokenStore,
  Effect.gen(function* () {
    const db = yield* Db
    const database = yield* Database
    const digest = yield* Digest.Digest
    const random = yield* SecureRandom.SecureRandom

    return UserTokenStore.of({
      list: Effect.fn("UserTokenStore.list")(function* (userId) {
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

export const listOrganizationTokens = Effect.fn("identity.listOrganizationTokens")(function* (
  organization: Slug,
): Effect.fn.Return<readonly UserToken[], UserTokenError, Db> {
  const db = yield* Db
  const [org] = yield* db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, organization))
    .limit(1)
    .pipe(atDatabase)
  if (org === undefined) return yield* invalid(`组织不存在: ${organization}`)
  return yield* db
    .select(tokenSummarySelection)
    .from(authTokens)
    .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
    .where(and(eq(authTokens.organizationId, org.id), isNull(authTokens.userId)))
    .groupBy(authTokens.id)
    .orderBy(desc(authTokens.createdAt))
    .pipe(atDatabase, Effect.flatMap(decodeUserTokens))
})

export const revokeAuthToken = Effect.fn("identity.revokeAuthToken")(function* (
  tokenId: string,
): Effect.fn.Return<boolean, UnavailableError, Db> {
  const rows = yield* (yield* Db)
    .delete(authTokens)
    .where(eq(authTokens.id, tokenId))
    .returning({ id: authTokens.id })
    .pipe(atDatabase)
  return rows.length > 0
})
