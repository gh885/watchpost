import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { EffectSqlAdapter } from "better-auth-effect"
import { betterAuth } from "better-auth"
import { SlugSchema } from "@watchpost/interfaces"
import { authBaseUrl, authSecret, authTrustedOrigins, databaseUrl } from "@watchpost/config"
import { live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Console, Effect, Layer, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"
import { authOptions } from "./auth.ts"

const emailSchema = Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+$/u))

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const cookieOf = (response: Response): string | undefined => {
  const raw = response.headers.get("set-cookie")
  if (raw === null) return undefined
  return raw
    .split(/,(?=[^;]+?=)/u)
    .map((part) => part.split(";")[0] ?? "")
    .filter((pair) => pair.includes("="))
    .join("; ")
}

const provision = Command.make(
  "provision-identity",
  {
    email: Argument.String("email").pipe(Argument.withSchema(emailSchema)),
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
    team: Flag.String("team").pipe(Flag.withSchema(SlugSchema)),
    password: Flag.String("password").pipe(
      Flag.withSchema(Schema.String.check(Schema.isMinLength(8))),
      Flag.optional,
    ),
  },
  Effect.fn("identity.provision")(function* ({ email, organization, team, password }) {
    const random = yield* SecureRandom.SecureRandom
    const secret = yield* authSecret
    const baseUrl = yield* authBaseUrl
    const trustedOrigins = yield* authTrustedOrigins
    const credential = password._tag === "Some" ? password.value : yield* random.uuidV4()
    const database = yield* EffectSqlAdapter.make()
    const auth = betterAuth({
      ...authOptions({ secret, baseUrl, trustedOrigins }),
      database,
    })
    const bound = EffectSqlAdapter.bind(auth)

    const signUp = yield* bound.use((api) =>
      api.signUpEmail({
        body: { email, password: credential, name: email },
        asResponse: true,
      }),
    )
    const cookie = cookieOf(signUp)
    if (cookie === undefined) return yield* Effect.die("注册未返回会话 cookie")
    const headers = new Headers({ cookie })

    const created = yield* bound.use((api) =>
      api.createOrganization({ body: { name: organization, slug: organization }, headers }),
    )
    const createdTeam = yield* bound.use((api) =>
      api.createTeam({ body: { name: team, organizationId: created.id }, headers }),
    )

    yield* Console.log(
      JSON.stringify({
        email,
        password: credential,
        organizationId: created.id,
        teamId: createdTeam.id,
      }),
    )
  }, Effect.provide(connection)),
)

provision.pipe(
  Command.run({ version: "0.0.0" }),
  Effect.provide([
    NodeServices.layer,
    SecureRandom.layerWebCrypto,
    ConfigProvider.layer(ConfigProvider.fromEnv()),
  ]),
  NodeRuntime.runMain,
)
