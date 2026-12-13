import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import { betterAuth } from "better-auth"
import { EffectSqlAdapter } from "better-auth-effect"
import { Effect, Option, type Redacted } from "effect"
import type { SqlClient } from "effect/sql"
import { SecureRandom } from "effect/crypto"
import { authOptions } from "./auth.ts"
import type { IdentityError } from "./identity.ts"
import type { Slug } from "@watchpost/projects/model"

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

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const cookieOf = (response: Response): Option.Option<string> =>
  Option.map(Option.fromNullOr(response.headers.get("set-cookie")), (raw) =>
    raw
      .split(/,(?=[^;]+?=)/u)
      .map((part) => part.split(";")[0] ?? "")
      .filter((pair) => pair.includes("="))
      .join("; "),
  )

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
  const database = yield* EffectSqlAdapter.make().pipe(Effect.mapError(unavailable))
  const auth = betterAuth({
    ...authOptions({
      secret: input.secret,
      baseUrl: input.baseUrl,
      trustedOrigins: input.trustedOrigins,
    }),
    database,
  })
  const bound = EffectSqlAdapter.bind(auth)

  const signUp = yield* bound
    .use((api) =>
      api.signUpEmail({
        body: { email: input.email, password, name: input.email },
        asResponse: true,
      }),
    )
    .pipe(Effect.mapError(unavailable))
  const cookie = cookieOf(signUp)
  if (Option.isNone(cookie)) {
    return yield* withCause(new CorruptError(), new Error("注册未返回会话 cookie"))
  }
  const headers = new Headers({ cookie: cookie.value })

  const created = yield* bound
    .use((api) =>
      api.createOrganization({
        body: { name: input.organization, slug: input.organization },
        headers,
      }),
    )
    .pipe(Effect.mapError(unavailable))
  const team = yield* bound
    .use((api) =>
      api.createTeam({
        body: { name: input.team, organizationId: created.id },
        headers,
      }),
    )
    .pipe(Effect.mapError(unavailable))

  return {
    email: input.email,
    password,
    organizationId: created.id,
    teamId: team.id,
  }
})
