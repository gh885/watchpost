import { InvalidError } from "@watchpost/failure"
import { Database, Db, atDecode, decodeRow, epochOf, epochOfNullable } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/db"
import { and, eq, inArray } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { normalizeScopes } from "../access/permissions.ts"
import { organizationMembers } from "../organization/schema.ts"
import { IssuedUserTokenSchema, type IssuedUserToken, type TokenIssueOptions } from "./model.ts"
import { authTokenProjects, authTokens, encodeAuthTokenInsert } from "./schema.ts"
import type { UserTokenError } from "./user-token-store.ts"

const decodeIssuedToken = decodeRow(IssuedUserTokenSchema)
const textEncoder = new TextEncoder()

export type IssueAuthTokenInput = TokenIssueOptions & {
  readonly userId: string | null
  readonly organizationId: string | null
  readonly name: string
  readonly requireEnabledProjects: boolean
}

export const issueWith = Effect.fn("identity.issueAuthToken")(function* (
  database: Database["Service"],
  digest: Digest.Digest["Service"],
  random: SecureRandom.SecureRandom["Service"],
  input: IssueAuthTokenInput,
): Effect.fn.Return<IssuedUserToken, UserTokenError> {
  const scopes = normalizeScopes(input.scopes)
  if (scopes.length === 0) return yield* new InvalidError({ reason: "至少需要一个 scope" })
  const projectIds = [...new Set(input.projectIds)].toSorted()
  const token = Hex.encode(yield* random.randomBytes(32))
  const tokenHash = yield* digest.digestHex(Digest.sha256, textEncoder.encode(token))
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
        if (rows.length !== projectIds.length)
          return yield* new InvalidError({ reason: "项目不存在" })
        if (
          input.organizationId !== null &&
          rows.some((project) => project.organizationId !== input.organizationId)
        ) {
          return yield* new InvalidError({ reason: "项目不属于组织" })
        }
        if (input.userId !== null) {
          const memberships = yield* tx
            .select({ organizationId: organizationMembers.organizationId })
            .from(organizationMembers)
            .where(eq(organizationMembers.userId, input.userId))
          const orgIds = new Set(memberships.map((membership) => membership.organizationId))
          if (rows.some((project) => !orgIds.has(project.organizationId))) {
            return yield* new InvalidError({ reason: "项目不属于用户所在组织" })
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
      if (created === undefined) return yield* new InvalidError({ reason: "创建 token 失败" })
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
