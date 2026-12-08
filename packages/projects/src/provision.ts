import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Argument, Command, Flag } from "effect/cli"
import { OrganizationIdSchema, ProjectIdSchema, TeamIdSchema } from "@watchpost/interfaces"
import { Database, Db } from "@watchpost/postgres"
import { database } from "./database.ts"
import { ProjectSlugSchema } from "./project.ts"
import { projectKeys, projects, projectTeams } from "./postgres/schema.ts"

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
  Effect.fn("projects.provision")(function* ({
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
    if (teamIds.length === 0) return yield* Effect.die("项目必须至少属于一个 team")
    const databaseLayer = yield* Database
    const random = yield* SecureRandom.SecureRandom
    const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
    yield* databaseLayer.transaction(
      Effect.gen(function* () {
        const db = yield* Db
        yield* db.insert(projects).values({
          id: projectId,
          organizationId,
          slug,
          projectRoot: Option.getOrNull(projectRoot),
        })
        yield* db.insert(projectTeams).values(teamIds.map((teamId) => ({ projectId, teamId })))
        yield* db.insert(projectKeys).values({ projectId, publicKey })
      }),
    )
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))({
      projectId,
      publicKey,
    })
    yield* Console.log(output)
    return yield* Effect.void
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  SecureRandom.layerWebCrypto,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  database.pipe(Layer.provide(NodeServices.layer)),
)

const program = provision.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
