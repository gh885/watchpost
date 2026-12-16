import { ProjectIdSchema } from "@watchpost/projects"
import { configureProject } from "@watchpost/projects/db"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { logJson, runCli } from "./cli.ts"

const print = logJson(Schema.Struct({ projectId: ProjectIdSchema, configRevision: Schema.Int }))

runCli(
  Command.make(
    "configure-project",
    {
      projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
      projectRoot: Flag.String("project-root").pipe(Flag.optional),
      eventQuota: Flag.Int("event-quota").pipe(Flag.optional),
    },
    Effect.fn("ops.configureProject")(function* ({ projectId, projectRoot, eventQuota }) {
      const configured = yield* configureProject({
        projectId,
        projectRoot,
        eventQuotaPerHour: eventQuota,
      }).pipe(Effect.orDie)
      if (Option.isNone(configured)) return yield* Effect.die(`项目不存在: ${projectId}`)
      return yield* print(configured.value)
    }),
  ),
)
