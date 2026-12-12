import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { databaseUrl } from "@watchpost/config"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { live as postgres } from "@watchpost/postgres"
import { configureProject } from "@watchpost/projects"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const outputSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  configRevision: Schema.Int,
})

const configure = Command.make(
  "configure-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    projectRoot: Flag.String("project-root").pipe(Flag.optional),
    eventQuota: Flag.Int("event-quota").pipe(Flag.optional),
  },
  Effect.fn("ops.configureProject")(function* ({ projectId, projectRoot, eventQuota }) {
    const configured = yield* configureProject({
      projectId,
      projectRoot: Option.getOrUndefined(projectRoot),
      eventQuotaPerHour: Option.getOrUndefined(eventQuota),
    }).pipe(Effect.orDie)
    if (Option.isNone(configured)) return yield* Effect.die(`项目不存在: ${projectId}`)
    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))(configured.value)
    return yield* Console.log(output)
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
)

const program = configure.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
