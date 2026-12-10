import { failureCodeSchema } from "@watchpost/model"
import { type ProjectId, type Slug } from "@watchpost/projects/model"
import { Database, Db } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import {
  authTokenProjects,
  authTokens,
  encodeAuthTokenInsert,
  organizations,
  users,
} from "./postgres/schema.ts"
import { READ_SCOPE_VALUES, type AuthScope } from "./scope.ts"

export class ProvisionTokenError extends Schema.TaggedError<
  ProvisionTokenError,
  { readonly brand: unique symbol }
>()("ProvisionTokenError", {
  code: failureCodeSchema(["Invalid", "NotFound", "Unavailable"]),
  cause: Schema.Defect(),
}) {}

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

const unavailable = (cause: unknown) =>
  cause instanceof ProvisionTokenError
    ? cause
    : new ProvisionTokenError({ code: "Unavailable", cause })

const invalid = (reason: string) =>
  new ProvisionTokenError({ code: "Invalid", cause: new Error(reason) })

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
      .pipe(Effect.mapError(unavailable))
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
      .pipe(Effect.mapError(unavailable))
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
        }).pipe(Effect.mapError((cause) => new ProvisionTokenError({ code: "Invalid", cause })))
        const inserted = yield* tx
          .insert(authTokens)
          .values(values)
          .returning({ id: authTokens.id })
        const id = inserted[0]?.id
        if (id === undefined) return yield* invalid("创建 token 失败")
        if (input.projectIds.length > 0) {
          yield* tx
            .insert(authTokenProjects)
            .values(input.projectIds.map((projectId) => ({ tokenId: id, projectId })))
        }
        return id
      }),
    )
    .pipe(Effect.mapError(unavailable))

  return { tokenId, scopes: input.scopes, token }
})
