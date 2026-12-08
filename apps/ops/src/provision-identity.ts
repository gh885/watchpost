import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { authBaseUrl, authSecret, authTrustedOrigins, databaseUrl } from "@watchpost/config"
import { provisionIdentity } from "@watchpost/identity"
import { SlugSchema } from "@watchpost/projects/model"
import { live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Console, Effect, Layer, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

const emailSchema = Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+$/u))

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const outputSchema = Schema.Struct({
  email: emailSchema,
  password: Schema.String,
  organizationId: Schema.String,
  teamId: Schema.String,
})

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
  Effect.fn("ops.provisionIdentity")(function* ({ email, organization, team, password }) {
    const secret = yield* authSecret
    const baseUrl = yield* authBaseUrl
    const trustedOrigins = yield* authTrustedOrigins
    const provisioned = yield* provisionIdentity({
      email,
      organization,
      team,
      password,
      secret,
      baseUrl,
      trustedOrigins,
    }).pipe(Effect.orDie)
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))(provisioned)
    yield* Console.log(output)
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  SecureRandom.layerWebCrypto,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
)

const program = provision.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
