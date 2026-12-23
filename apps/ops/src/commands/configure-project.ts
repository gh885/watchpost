import { ProjectIdSchema } from "@watchpost/projects"
import { configureProject } from "@watchpost/projects/db"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { logJson, runCli } from "../cli.ts"

const positiveInt = Schema.Int.check(Schema.isGreaterThan(0))
const print = logJson(Schema.Struct({ projectId: ProjectIdSchema, configRevision: Schema.Int }))

const patchField = <A>(
  value: Option.Option<A>,
  clear: boolean,
  label: string,
): Effect.Effect<Option.Option<Option.Option<A>>> => {
  if (Option.isSome(value) && clear) {
    return Effect.die(`不能同时传入 --${label} 与 --clear-${label}`)
  }
  if (clear) return Effect.succeedSome(Option.none())
  if (Option.isSome(value)) return Effect.succeedSome(Option.some(value.value))
  return Effect.succeedNone
}

runCli(
  Command.make(
    "configure-project",
    {
      projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
      projectRoot: Flag.String("project-root").pipe(
        Flag.withSchema(Schema.NonEmptyString),
        Flag.optional,
      ),
      clearProjectRoot: Flag.Boolean("clear-project-root"),
      eventQuota: Flag.Int("event-quota").pipe(Flag.withSchema(positiveInt), Flag.optional),
      clearEventQuota: Flag.Boolean("clear-event-quota"),
      transactionQuota: Flag.Int("transaction-quota").pipe(
        Flag.withSchema(positiveInt),
        Flag.optional,
      ),
      clearTransactionQuota: Flag.Boolean("clear-transaction-quota"),
    },
    Effect.fn("ops.configureProject")(function* ({
      projectId,
      projectRoot,
      clearProjectRoot,
      eventQuota,
      clearEventQuota,
      transactionQuota,
      clearTransactionQuota,
    }) {
      const configured = yield* configureProject({
        projectId,
        projectRoot: yield* patchField(projectRoot, clearProjectRoot, "project-root"),
        eventQuotaPerHour: yield* patchField(eventQuota, clearEventQuota, "event-quota"),
        transactionQuotaPerHour: yield* patchField(
          transactionQuota,
          clearTransactionQuota,
          "transaction-quota",
        ),
      }).pipe(Effect.orDie)
      if (Option.isNone(configured)) return yield* Effect.die(`项目不存在或已禁用: ${projectId}`)
      return yield* print(configured.value)
    }),
  ),
)
