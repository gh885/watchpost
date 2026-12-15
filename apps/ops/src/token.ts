import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { databaseUrl } from "@watchpost/config"
import { AuthScopeSchema } from "@watchpost/identity"
import { provisionToken } from "@watchpost/identity/db"
import { live as postgres } from "@watchpost/postgres"
import { ProjectIdSchema, SlugSchema } from "@watchpost/projects"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"

const emailSchema = Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+$/u))

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const splitList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "")

const outputSchema = Schema.Struct({
  tokenId: Schema.String,
  scopes: Schema.Array(AuthScopeSchema),
  token: Schema.String,
})

const issueToken = Command.make(
  "issue-token",
  {
    name: Argument.String("name").pipe(
      Argument.withSchema(Schema.String.check(Schema.isMinLength(1))),
    ),
    email: Flag.String("email").pipe(Flag.withSchema(emailSchema), Flag.optional),
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema), Flag.optional),
    scopes: Flag.String("scopes").pipe(Flag.withSchema(Schema.String)),
    projects: Flag.String("projects").pipe(Flag.optional),
    expiresInDays: Flag.Int("expires-in-days").pipe(Flag.optional),
  },
  Effect.fn("ops.issueToken")(function* ({
    name,
    email,
    organization,
    scopes,
    projects,
    expiresInDays,
  }) {
    const granted = yield* Schema.decodeUnknownEffect(Schema.Array(AuthScopeSchema))(
      splitList(scopes),
    ).pipe(Effect.orDie)
    const projectIds = yield* Schema.decodeEffect(Schema.Array(ProjectIdSchema))(
      splitList(Option.getOrElse(projects, () => "")),
    ).pipe(Effect.orDie)
    const provisioned = yield* provisionToken({
      name,
      email,
      organization,
      scopes: granted,
      projectIds,
      expiresInDays,
    }).pipe(Effect.orDie)
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))(provisioned)
    yield* Console.log(output)
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
)

const program = issueToken.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
