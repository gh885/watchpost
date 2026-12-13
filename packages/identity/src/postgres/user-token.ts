import {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
  withCause,
} from "@watchpost/model"
import { Database, Db, epochSeconds } from "@watchpost/postgres"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { projects } from "@watchpost/projects/postgres/schema"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { AuthScopeSchema } from "../scope.ts"
import { type CreateUserTokenInput, UserTokenStore, type UserTokenError } from "../user-token.ts"
import { authTokenProjects, authTokens, organizationMembers } from "./schema.ts"

const isUserTokenError = (cause: unknown): cause is UserTokenError =>
  cause instanceof CorruptError ||
  cause instanceof InvalidError ||
  cause instanceof NotFoundError ||
  cause instanceof UnavailableError

const unavailable = (cause: unknown) =>
  isUserTokenError(cause) ? cause : withCause(new UnavailableError(), cause)

const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

const invalid = (reason: string) => withCause(new InvalidError(), new Error(reason))

const projectIdsSelection = sql<
  string[]
>`coalesce(array_agg(${authTokenProjects.projectId} order by ${authTokenProjects.projectId}) filter (where ${authTokenProjects.projectId} is not null), '{}')`

const selection = {
  tokenId: authTokens.id,
  name: authTokens.name,
  scopes: authTokens.scopes,
  projectIds: projectIdsSelection,
  expiresAt: authTokens.expiresAt,
  createdAt: authTokens.createdAt,
}

const tokenRow = Schema.Struct({
  tokenId: Schema.String.check(Schema.isUUID()),
  name: Schema.String,
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(ProjectIdSchema),
  expiresAt: Schema.OptionFromNullOr(epochSeconds),
  createdAt: epochSeconds,
})

const decodeTokens = Schema.decodeEffect(Schema.Array(tokenRow))

export const userTokenStore = Layer.effect(
  UserTokenStore,
  Effect.gen(function* () {
    const db = yield* Db
    const database = yield* Database
    const digest = yield* Digest.Digest
    const random = yield* SecureRandom.SecureRandom

    return UserTokenStore.of({
      list: Effect.fn("UserTokenStore.list")(function* (userId) {
        const rows = yield* db
          .select(selection)
          .from(authTokens)
          .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
          .where(and(eq(authTokens.userId, userId), isNull(authTokens.organizationId)))
          .groupBy(authTokens.id)
          .orderBy(desc(authTokens.createdAt))
          .pipe(Effect.mapError(unavailable))
        return yield* decodeTokens(rows).pipe(Effect.mapError(corrupt))
      }),
      create: Effect.fn("UserTokenStore.create")(function* (input: CreateUserTokenInput) {
        if (input.scopes.length === 0) return yield* invalid("至少需要一个 scope")
        const token = `${yield* random.uuidV4()}${yield* random.uuidV4()}`.replaceAll("-", "")
        const tokenHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
        const now = yield* DateTime.now
        const expiresAt = Option.getOrNull(
          Option.map(input.expiresInDays, (days) => DateTime.toDate(DateTime.add(now, { days }))),
        )
        const projectIds = [...new Set(input.projectIds)]

        const tokenId = yield* database
          .transaction(
            Effect.gen(function* () {
              const tx = yield* Db
              if (projectIds.length > 0) {
                const rows = yield* tx
                  .select({ id: projects.id, organizationId: projects.organizationId })
                  .from(projects)
                  .where(and(inArray(projects.id, projectIds), eq(projects.enabled, true)))
                if (rows.length !== projectIds.length) return yield* invalid("项目不存在")
                const memberships = yield* tx
                  .select({ organizationId: organizationMembers.organizationId })
                  .from(organizationMembers)
                  .where(eq(organizationMembers.userId, input.userId))
                const organizationIds = new Set(
                  memberships.map((membership) => membership.organizationId),
                )
                if (rows.some((project) => !organizationIds.has(project.organizationId))) {
                  return yield* invalid("项目不属于用户所在组织")
                }
              }
              const inserted = yield* tx
                .insert(authTokens)
                .values({
                  userId: input.userId,
                  name: Option.getOrElse(input.name, () => ""),
                  tokenHash,
                  scopes: [...input.scopes],
                  expiresAt,
                })
                .returning({ id: authTokens.id })
              const id = inserted[0]?.id
              if (id === undefined) return yield* invalid("创建 token 失败")
              if (projectIds.length > 0) {
                yield* tx
                  .insert(authTokenProjects)
                  .values(projectIds.map((projectId) => ({ tokenId: id, projectId })))
              }
              return id
            }),
          )
          .pipe(Effect.mapError(unavailable))

        const created = yield* db
          .select(selection)
          .from(authTokens)
          .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
          .where(eq(authTokens.id, tokenId))
          .groupBy(authTokens.id)
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const tokens = yield* decodeTokens(created).pipe(Effect.mapError(corrupt))
        const issued = tokens[0]
        if (issued === undefined) return yield* corrupt("读取新建的 token 失败")
        return { ...issued, token }
      }),
      revoke: Effect.fn("UserTokenStore.revoke")(function* (userId, tokenId) {
        const rows = yield* db
          .delete(authTokens)
          .where(and(eq(authTokens.id, tokenId), eq(authTokens.userId, userId)))
          .returning({ id: authTokens.id })
          .pipe(Effect.mapError(unavailable))
        return rows.length > 0
      }),
    })
  }),
)
