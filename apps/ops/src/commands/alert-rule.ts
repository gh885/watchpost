import {
  ALERT_CONDITION_VALUES,
  AlertRuleNameSchema,
  AlertRuleSchema,
  AlertThrottleSecondsSchema,
  AlertThresholdSchema,
  AlertWindowSecondsSchema,
  DEFAULT_ALERT_THROTTLE_SECONDS,
  DEFAULT_ALERT_WINDOW_SECONDS,
  EnvironmentNameSchema,
  type AlertAction,
  type AlertCondition,
} from "@watchpost/alerts"
import { AlertStore, validateAlertActions } from "@watchpost/alerts/service"
import { EmailSchema } from "@watchpost/identity"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Option, Schema } from "effect"
import { CliError, Command, Flag } from "effect/cli"

import { printJson, requireOption, withCliError } from "../cli.ts"

const project = Flag.String("project").pipe(Flag.withSchema(ProjectIdSchema))
const printRule = printJson(AlertRuleSchema)
const printRules = printJson(Schema.Struct({ rules: Schema.Array(AlertRuleSchema) }))

const EVENT_FREQUENCY_NEEDS_THRESHOLD = "--condition event_frequency 需要 --threshold"

type ConditionFlags = {
  readonly condition: (typeof ALERT_CONDITION_VALUES)[number]
  readonly threshold: Option.Option<number>
  readonly windowSeconds: Option.Option<number>
}

const conditionError = (input: ConditionFlags): string | undefined => {
  if (input.condition === "event_frequency") {
    return Option.isNone(input.threshold) ? EVENT_FREQUENCY_NEEDS_THRESHOLD : undefined
  }
  if (Option.isSome(input.threshold)) return "仅 --condition event_frequency 支持 --threshold"
  if (Option.isSome(input.windowSeconds))
    return "仅 --condition event_frequency 支持 --window-seconds"
  return undefined
}

type CreateRuleFlags = ConditionFlags & {
  readonly project: ProjectId
  readonly name: string
  readonly environment: Option.Option<string>
  readonly throttleSeconds: number
  readonly webhook: Option.Option<string>
  readonly email: Option.Option<string>
  readonly allowPrivateWebhook: boolean
}

const runCreate = Effect.fn("ops.createAlertRule")(function* (input: CreateRuleFlags) {
  yield* (yield* ProjectStore).get(input.project).pipe(
    Effect.catchTag("NotFoundError", () =>
      Effect.fail(
        new CliError.UserError({
          cause: input.project,
          userMessage: `项目不存在或已禁用: ${input.project}`,
        }),
      ),
    ),
  )
  const actions: AlertAction[] = []
  if (Option.isSome(input.webhook)) {
    actions.push({ type: "webhook", url: input.webhook.value })
  }
  if (Option.isSome(input.email)) {
    actions.push({ type: "email", to: input.email.value })
  }
  yield* validateAlertActions(actions, { allowPrivateTargets: input.allowPrivateWebhook })
  const condition: AlertCondition =
    input.condition === "event_frequency"
      ? {
          type: "event_frequency",
          threshold: yield* requireOption(input.threshold, EVENT_FREQUENCY_NEEDS_THRESHOLD),
          window_seconds: Option.getOrElse(input.windowSeconds, () => DEFAULT_ALERT_WINDOW_SECONDS),
        }
      : { type: input.condition }
  const rule = yield* (yield* AlertStore).createRule({
    projectId: input.project,
    name: input.name,
    environment: input.environment,
    condition,
    throttleSeconds: input.throttleSeconds,
    enabled: true,
    actions,
  })
  yield* printRule(rule)
})

const create = Command.make(
  "create",
  {
    project,
    name: Flag.String("name").pipe(Flag.withSchema(AlertRuleNameSchema)),
    environment: Flag.String("environment").pipe(
      Flag.withSchema(EnvironmentNameSchema),
      Flag.optional,
    ),
    condition: Flag.Literals("condition", ALERT_CONDITION_VALUES).pipe(
      Flag.withDefault("new_issue" as const),
    ),
    threshold: Flag.Int("threshold").pipe(Flag.withSchema(AlertThresholdSchema), Flag.optional),
    windowSeconds: Flag.Int("window-seconds").pipe(
      Flag.withSchema(AlertWindowSecondsSchema),
      Flag.optional,
    ),
    throttleSeconds: Flag.Int("throttle-seconds").pipe(
      Flag.withSchema(AlertThrottleSecondsSchema),
      Flag.withDefault(DEFAULT_ALERT_THROTTLE_SECONDS),
    ),
    webhook: Flag.String("webhook").pipe(Flag.optional),
    email: Flag.String("email").pipe(Flag.withSchema(EmailSchema), Flag.optional),
    allowPrivateWebhook: Flag.Boolean("allow-private-webhook").pipe(Flag.withDefault(false)),
  },
  (input) => withCliError(runCreate(input)),
).pipe(
  Command.validate((input) => {
    const message = conditionError(input)
    return message === undefined
      ? Effect.void
      : Effect.fail(new CliError.ValidationError({ message }))
  }),
  Command.withDescription("创建告警规则"),
)

const listAlertRules = Effect.fn("ops.listAlertRules")(function* (projectId: ProjectId) {
  const rules = yield* (yield* AlertStore).rules(projectId)
  yield* printRules({ rules })
})

const list = Command.make("list", { project }, (input) =>
  withCliError(listAlertRules(input.project)),
).pipe(Command.withDescription("列出启用中的告警规则"))

export const alertRuleCommand = Command.make("alert-rule").pipe(
  Command.withDescription("管理告警规则"),
  Command.withSubcommands([create, list]),
)
