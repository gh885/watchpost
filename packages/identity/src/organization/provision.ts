import {
  CorruptError,
  InvalidError,
  type NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
import { type Database, Db, atDatabase } from "@watchpost/postgres"
import type { ProjectId, Slug } from "@watchpost/projects"
import { betterAuth } from "better-auth"
import { EffectSqlAdapter } from "better-auth-effect"
import { eq } from "drizzle-orm"
import { Effect, Option, type Redacted } from "effect"
import { type Digest, SecureRandom } from "effect/crypto"
import type { SqlClient } from "effect/sql"

import { isReadScope, type AuthScope } from "../access/permissions.ts"
import { authOptions } from "../session/auth.ts"
import type { IdentityError } from "../session/service.ts"
import { users } from "../session/tables.ts"
import { issueAuthToken } from "../token/issue.ts"
import { organizations } from "./tables.ts"

export type ProvisionIdentityInput = {
  readonly email: string
  readonly organization: Slug
  readonly team: Slug
  readonly password: Option.Option<string>
  readonly secret: Redacted.Redacted
  readonly baseUrl: string
  readonly trustedOrigins: readonly string[]
}

export type ProvisionedIdentity = {
  readonly email: string
  readonly password: string
  readonly organizationId: string
  readonly teamId: string
}

const cookieOf = (response: Response): Option.Option<string> => {
  const pairs = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0]?.trim() ?? "")
    .filter((pair) => pair.includes("="))
  return pairs.length === 0 ? Option.none() : Option.some(pairs.join("; "))
}

export const provisionIdentity = Effect.fn("identity.provision")(function* (
  input: ProvisionIdentityInput,
): Effect.fn.Return<
  ProvisionedIdentity,
  IdentityError,
  SecureRandom.SecureRandom | SqlClient.SqlClient
> {
  const random = yield* SecureRandom.SecureRandom
  const credential = Option.getOrElse(input.password, () => "")
  const password = credential === "" ? yield* random.uuidV4() : credential
  const database = yield* EffectSqlAdapter.make().pipe(atDatabase)
  const bound = EffectSqlAdapter.bind(
    betterAuth({
      ...authOptions({
        secret: input.secret,
        baseUrl: input.baseUrl,
        trustedOrigins: input.trustedOrigins,
      }),
      database,
    }),
  )

  const signUp = yield* bound
    .use((api) =>
      api.signUpEmail({
        body: { email: input.email, password, name: input.email },
        asResponse: true,
      }),
    )
    .pipe(atDatabase)
  const cookie = cookieOf(signUp)
  if (Option.isNone(cookie)) return yield* new CorruptError({ reason: "注册未返回会话 cookie" })
  const headers = new Headers({ cookie: cookie.value })

  const created = yield* bound
    .use((api) =>
      api.createOrganization({
        body: { name: input.organization, slug: input.organization },
        headers,
      }),
    )
    .pipe(atDatabase)
  const team = yield* bound
    .use((api) =>
      api.createTeam({
        body: { name: input.team, organizationId: created.id },
        headers,
      }),
    )
    .pipe(atDatabase)

  return { email: input.email, password, organizationId: created.id, teamId: team.id }
})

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

const invalid = (reason: string) => new InvalidError({ reason })

const resolveSubject = Effect.fn("identity.resolveTokenSubject")(function* (
  input: ProvisionTokenInput,
): Effect.fn.Return<
  { readonly userId: string | null; readonly organizationId: string | null },
  ProvisionTokenError,
  Db
> {
  const db = yield* Db
  if (Option.isSome(input.email) && Option.isSome(input.organization)) {
    return yield* invalid("--email 与 --organization 只能选一个")
  }
  if (Option.isSome(input.organization)) {
    const slug = input.organization.value
    const [row] = yield* db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return yield* invalid(`组织不存在: ${slug}`)
    const denied = input.scopes.filter((scope) => !isReadScope(scope))
    if (denied.length > 0) {
      return yield* invalid(`组织 token 仅支持只读 scope: ${denied.join(", ")}`)
    }
    return { userId: null, organizationId: row.id }
  }
  if (Option.isSome(input.email)) {
    const address = input.email.value
    const [row] = yield* db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, address))
      .limit(1)
      .pipe(atDatabase)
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
  if (Option.isSome(input.expiresInDays) && input.expiresInDays.value <= 0) {
    return yield* invalid("--expires-in-days 必须大于 0")
  }
  const subject = yield* resolveSubject(input)
  const issued = yield* issueAuthToken({
    ...subject,
    name: input.name,
    scopes: input.scopes,
    projectIds: input.projectIds,
    expiresInDays: input.expiresInDays,
    requireEnabledProjects: true,
  })
  return { tokenId: issued.tokenId, scopes: issued.scopes, token: issued.token }
})
