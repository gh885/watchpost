import { CorruptError, InvalidError, NotFoundError, UnavailableError } from "@watchpost/model"
import { type ProjectId, type Slug } from "@watchpost/projects/model"
import { Database, Db, toCorrupt, toUnavailable } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/postgres/schema"
import { eq, inArray } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import {
  authTokenProjects,
  authTokens,
  encodeAuthTokenInsert,
  organizationMembers,
  organizations,
  users,
} from "./postgres/schema.ts"
import { READ_SCOPE_VALUES, type AuthScope } from "./scope.ts"

export type ProvisionTokenError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type ProvisionTokenInput = {
  readonly name: string
  readonly email: Option.Option<string>
  readonly organization: Option.Option<Slug>
  readonly scopes: readonly AuthScope[]
  readonly projectIds: readonly ProjectId[]
  readonly expiresInDays: Option.Option<number>
}

export type ProvisionedToken = {
  readonly tokenId: string
  readonly scopes: readonly AuthScope[]
  readonly token: string
}

type Subject = {
  readonly userId: string | null
  readonly organizationId: string | null
}

const isProvisionTokenError = (cause: unknown): cause is ProvisionTokenError =>
  cause instanceof CorruptError ||
  cause instanceof InvalidError ||
  cause instanceof NotFoundError ||
  cause instanceof UnavailableError

const toProvisionTokenError = (cause: unknown) =>
  isProvisionTokenError(cause) ? cause : toUnavailable(cause)

const invalid = (reason: string) => new InvalidError({ reason })

const resolveSubject = Effect.fn("identity.resolveTokenSubject")(function* (
  input: ProvisionTokenInput,
): Effect.fn.Return<Subject, ProvisionTokenError, Db> {
  const db = yield* Db
  if (Option.isSome(input.email) && Option.isSome(input.organization)) {
    return yield* invalid("--email 与 --organization 只能选一个")
  }
  if (Option.isSome(input.organization)) {
    const slug = input.organization.value
    const rows = yield* db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1)
      .pipe(Effect.mapError(toProvisionTokenError))
    const row = rows[0]
    if (row === undefined) return yield* invalid(`组织不存在: ${slug}`)
    const denied = input.scopes.filter(
      (scope) => !(READ_SCOPE_VALUES as readonly AuthScope[]).includes(scope),
    )
    if (denied.length > 0) {
      return yield* invalid(`组织 token 仅支持只读 scope: ${denied.join(", ")}`)
    }
    return { userId: null, organizationId: row.id }
  }
  if (Option.isSome(input.email)) {
    const address = input.email.value
    const rows = yield* db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, address))
      .limit(1)
      .pipe(Effect.mapError(toProvisionTokenError))
    const row = rows[0]
    if (row === undefined) return yield* invalid(`用户不存在: ${address}`)
    return { userId: row.id, organizationId: null }
  }
  return yield* invalid("需要 --email 或 --organization")
})

export const provisionToken = Effect.fn("identity.provisionToken")(function* (
  input: ProvisionTokenInput,
): Effect.fn.Return<
  ProvisionedToken,
  ProvisionTokenError,
  Database | Db | Digest.Digest | SecureRandom.SecureRandom
> {
  if (input.scopes.length === 0) return yield* invalid("至少需要一个 scope")
  const subject = yield* resolveSubject(input)
  const database = yield* Database
  const digest = yield* Digest.Digest
  const random = yield* SecureRandom.SecureRandom

  const projectIds = [...new Set(input.projectIds)]
  const token = `${yield* random.uuidV4()}${yield* random.uuidV4()}`.replaceAll("-", "")
  const tokenHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
  const now = yield* DateTime.now
  const expiresAt = Option.map(input.expiresInDays, (days) =>
    DateTime.toDate(DateTime.add(now, { days })),
  )

  const tokenId = yield* database
    .transaction(
      Effect.gen(function* () {
        const tx = yield* Db
        const values = yield* encodeAuthTokenInsert({
          userId: subject.userId,
          organizationId: subject.organizationId,
          name: input.name,
          tokenHash,
          scopes: [...input.scopes],
          expiresAt,
        }).pipe(Effect.mapError(toCorrupt))
        const inserted = yield* tx
          .insert(authTokens)
          .values(values)
          .returning({ id: authTokens.id })
        const id = inserted[0]?.id
        if (id === undefined) return yield* invalid("创建 token 失败")
        if (projectIds.length > 0) {
          const rows = yield* tx
            .select({ id: projects.id, organizationId: projects.organizationId })
            .from(projects)
            .where(inArray(projects.id, projectIds))
          if (rows.length !== projectIds.length) return yield* invalid("项目不存在")
          if (
            subject.organizationId !== null &&
            rows.some((project) => project.organizationId !== subject.organizationId)
          ) {
            return yield* invalid("项目不属于组织")
          }
          if (subject.userId !== null) {
            const memberships = yield* tx
              .select({ organizationId: organizationMembers.organizationId })
              .from(organizationMembers)
              .where(eq(organizationMembers.userId, subject.userId))
            const organizationIds = new Set(
              memberships.map((membership) => membership.organizationId),
            )
            if (rows.some((project) => !organizationIds.has(project.organizationId))) {
              return yield* invalid("项目不属于用户所在组织")
            }
          }
          yield* tx
            .insert(authTokenProjects)
            .values(projectIds.map((projectId) => ({ tokenId: id, projectId })))
        }
        return id
      }),
    )
    .pipe(Effect.mapError(toProvisionTokenError))

  return { tokenId, scopes: input.scopes, token }
})
