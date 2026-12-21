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
  atDecode,
  decodeRow,
  decodeRows,
  epochMillis,
  epochOf,
  epochOfNullable,
} from "@watchpost/postgres"
import type { ProjectId, Slug } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Clock, DateTime, Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import {
  type AuthScope,
  AuthScopeSchema,
  type IssuedUserToken,
  IssuedUserTokenSchema,
  TokenAccessSchema,
  type UserToken,
  UserTokenSchema,
} from "../index.ts"
import { organizationMembers, organizations } from "../organization/tables.ts"
import { normalizeScopes } from "../permissions.ts"
import {
  type CreateUserTokenInput,
  TokenStore,
  type UserTokenError,
  UserTokenStore,
} from "../service.ts"
import { authTokenProjects, authTokens, encodeAuthTokenInsert } from "./tables.ts"

const unauthorized = () => new UnauthenticatedError()
const invalid = (reason: string) => new InvalidError({ reason })

const decodeTokenRow = decodeRow(
  Schema.Struct({
    id: Schema.String.check(Schema.isUUID()),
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
const decodeIssuedToken = decodeRow(IssuedUserTokenSchema)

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

export type IssueAuthTokenInput = {
  readonly userId: string | null
  readonly organizationId: string | null
  readonly name: string
  readonly scopes: readonly AuthScope[]
  readonly projectIds: readonly ProjectId[]
  readonly expiresInDays: Option.Option<number>
  readonly requireEnabledProjects: boolean
}

const issueWith = Effect.fn("identity.issueAuthToken")(function* (
  database: Database["Service"],
  digest: Digest.Digest["Service"],
  random: SecureRandom.SecureRandom["Service"],
  input: IssueAuthTokenInput,
): Effect.fn.Return<IssuedUserToken, UserTokenError> {
  const scopes = normalizeScopes(input.scopes)
  if (scopes.length === 0) return yield* invalid("至少需要一个 scope")
  const projectIds = [...new Set(input.projectIds)].toSorted()
  const token = Hex.encode(yield* random.randomBytes(32))
  const tokenHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
  const now = yield* DateTime.now
  const expiresAt = Option.map(input.expiresInDays, (days) =>
    DateTime.toDate(DateTime.add(now, { days })),
  )

  const row = yield* database.transaction(
    Effect.gen(function* () {
      const tx = yield* Db
      if (projectIds.length > 0) {
        const rows = yield* tx
          .select({ id: projects.id, organizationId: projects.organizationId })
          .from(projects)
          .where(
            input.requireEnabledProjects
              ? and(inArray(projects.id, projectIds), eq(projects.enabled, true))
              : inArray(projects.id, projectIds),
          )
        if (rows.length !== projectIds.length) return yield* invalid("项目不存在")
        if (
          input.organizationId !== null &&
          rows.some((project) => project.organizationId !== input.organizationId)
        ) {
          return yield* invalid("项目不属于组织")
        }
        if (input.userId !== null) {
          const memberships = yield* tx
            .select({ organizationId: organizationMembers.organizationId })
            .from(organizationMembers)
            .where(eq(organizationMembers.userId, input.userId))
          const orgIds = new Set(memberships.map((membership) => membership.organizationId))
          if (rows.some((project) => !orgIds.has(project.organizationId))) {
            return yield* invalid("项目不属于用户所在组织")
          }
        }
      }
      const values = yield* encodeAuthTokenInsert({
        userId: input.userId,
        organizationId: input.organizationId,
        name: input.name,
        tokenHash,
        scopes: [...scopes],
        expiresAt,
      }).pipe(atDecode)
      const [created] = yield* tx
        .insert(authTokens)
        .values(values)
        .returning({
          tokenId: authTokens.id,
          name: authTokens.name,
          scopes: authTokens.scopes,
          expiresAt: epochOfNullable(authTokens.expiresAt),
          createdAt: epochOf(authTokens.createdAt),
        })
      if (created === undefined) return yield* invalid("创建 token 失败")
      if (projectIds.length > 0) {
        yield* tx
          .insert(authTokenProjects)
          .values(projectIds.map((projectId) => ({ tokenId: created.tokenId, projectId })))
      }
      return created
    }),
  )

  return yield* decodeIssuedToken({ ...row, projectIds, token })
})

export const issueAuthToken = Effect.fn("identity.issueAuthToken")(function* (
  input: IssueAuthTokenInput,
): Effect.fn.Return<
  IssuedUserToken,
  UserTokenError,
  Database | Digest.Digest | SecureRandom.SecureRandom
> {
  return yield* issueWith(
    yield* Database,
    yield* Digest.Digest,
    yield* SecureRandom.SecureRandom,
    input,
  )
})

export const tokenStoreLayer = Layer.effect(
  TokenStore,
  Effect.gen(function* () {
    const db = yield* Db
    const digest = yield* Digest.Digest

    return TokenStore.of({
      authorize: Effect.fn("TokenStore.authorize")(function* (token) {
        if (token === "") return yield* unauthorized()
        const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
        const [candidate] = yield* db
          .select({
            id: authTokens.id,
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
