import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { databaseUrl } from "@watchpost/config"
import { organizationTeamIds } from "@watchpost/identity"
import { OrganizationIdSchema, ProjectIdSchema, TeamIdSchema } from "@watchpost/projects/model"
import { live as postgres } from "@watchpost/postgres"
import { provisionProject, ProjectSlugSchema } from "@watchpost/projects"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const outputSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  publicKey: Schema.String,
})

const provision = Command.make(
  "provision-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    organizationId: Flag.String("organization").pipe(Flag.withSchema(OrganizationIdSchema)),
    slug: Flag.String("slug").pipe(Flag.withSchema(ProjectSlugSchema)),
    teams: Flag.String("teams").pipe(Flag.withSchema(Schema.String)),
    projectRoot: Flag.String("project-root").pipe(Flag.optional),
  },
  Effect.fn("ops.provisionProject")(function* ({
    projectId,
    organizationId,
    slug,
    teams,
    projectRoot,
  }) {
    const teamIds = yield* Schema.decodeEffect(Schema.Array(TeamIdSchema))(
      teams
        .split(",")
        .map((team) => team.trim())
        .filter((team) => team !== ""),
    ).pipe(Effect.orDie)
    const allowedTeams = yield* organizationTeamIds(organizationId).pipe(Effect.orDie)
    const missingTeams = teamIds.filter((teamId) => !allowedTeams.has(teamId))
    if (missingTeams.length > 0) {
      return yield* Effect.die(`team 不属于组织: ${missingTeams.join(", ")}`)
    }
    const provisioned = yield* provisionProject({
      projectId,
      organizationId,
      slug,
      teamIds,
      projectRoot: Option.getOrUndefined(projectRoot),
    }).pipe(Effect.orDie)
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))(provisioned)
    return yield* Console.log(output)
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
