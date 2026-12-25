import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { configureProject } from "@watchpost/projects/db"
import { Effect, Option, Schema } from "effect"
import { Argument, CliError, Command, Flag } from "effect/cli"

import { positiveIntSchema, printJson, withCliError } from "../cli.ts"

const print = printJson(Schema.Struct({ projectId: ProjectIdSchema, configRevision: Schema.Int }))

type ConfigureProjectFlags = {
  readonly projectId: ProjectId
  readonly projectRoot: Option.Option<string>
  readonly clearProjectRoot: boolean
  readonly eventQuota: Option.Option<number>
  readonly clearEventQuota: boolean
  readonly transactionQuota: Option.Option<number>
  readonly clearTransactionQuota: boolean
}

const patchField = <A>(
  value: Option.Option<A>,
  clear: boolean,
): Option.Option<Option.Option<A>> => {
  if (clear) return Option.some(Option.none())
  return Option.map(value, (some) => Option.some(some))
}

const conflictMessage = (input: ConfigureProjectFlags): string | undefined => {
  if (Option.isSome(input.projectRoot) && input.clearProjectRoot) {
    return "--project-root 与 --clear-project-root 不能同时使用"
  }
  if (Option.isSome(input.eventQuota) && input.clearEventQuota) {
    return "--event-quota 与 --clear-event-quota 不能同时使用"
  }
  if (Option.isSome(input.transactionQuota) && input.clearTransactionQuota) {
    return "--transaction-quota 与 --clear-transaction-quota 不能同时使用"
  }
  return undefined
}

const run = Effect.fn("ops.configureProject")(function* (input: ConfigureProjectFlags) {
  const configured = yield* configureProject({
    projectId: input.projectId,
    projectRoot: patchField(input.projectRoot, input.clearProjectRoot),
    eventQuotaPerHour: patchField(input.eventQuota, input.clearEventQuota),
    transactionQuotaPerHour: patchField(input.transactionQuota, input.clearTransactionQuota),
  })
  if (Option.isNone(configured)) {
    return yield* new CliError.UserError({
      cause: input.projectId,
      userMessage: `项目不存在或已禁用: ${input.projectId}`,
    })
  }
  return yield* print(configured.value)
})

export const configureProjectCommand = Command.make(
  "configure-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    projectRoot: Flag.String("project-root").pipe(
      Flag.withSchema(Schema.NonEmptyString),
      Flag.optional,
    ),
    clearProjectRoot: Flag.Boolean("clear-project-root").pipe(Flag.withDefault(false)),
    eventQuota: Flag.Int("event-quota").pipe(Flag.withSchema(positiveIntSchema), Flag.optional),
    clearEventQuota: Flag.Boolean("clear-event-quota").pipe(Flag.withDefault(false)),
    transactionQuota: Flag.Int("transaction-quota").pipe(
      Flag.withSchema(positiveIntSchema),
      Flag.optional,
    ),
    clearTransactionQuota: Flag.Boolean("clear-transaction-quota").pipe(Flag.withDefault(false)),
  },
  (input) => withCliError(run(input)),
).pipe(
  Command.validate((input) => {
    const message = conflictMessage(input)
    return message === undefined
      ? Effect.void
      : Effect.fail(new CliError.ValidationError({ message }))
  }),
  Command.withDescription("修改项目配置并递增 configRevision"),
)
