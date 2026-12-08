import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { eq, sql } from "drizzle-orm"
import { ProjectIdSchema } from "@watchpost/interfaces"
import { Db } from "@watchpost/postgres"
import { database } from "./database.ts"
import { projects } from "./postgres/schema.ts"

const outputSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  configRevision: Schema.Int,
})

const configure = Command.make(
  "configure-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    projectRoot: Flag.String("project-root").pipe(Flag.optional),
  },
  Effect.fn("projects.configure")(function* ({ projectId, projectRoot }) {
    const db = yield* Db
    const rows = yield* db
      .update(projects)
      .set({
        projectRoot: Option.getOrNull(projectRoot),
        configRevision: sql`${projects.configRevision} + 1`,
      })
      .where(eq(projects.id, projectId))
      .returning({ configRevision: projects.configRevision })
    const row = rows[0]
    if (row === undefined) return yield* Effect.die(`项目不存在: ${projectId}`)
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))({
      projectId,
      configRevision: row.configRevision,
    })
    yield* Console.log(output)
    return yield* Effect.void
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  database.pipe(Layer.provide(NodeServices.layer)),
)

const program = configure.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
