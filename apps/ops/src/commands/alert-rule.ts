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
import { AlertStore, parseAlertActionSources } from "@watchpost/alerts/db"
import { EmailSchema } from "@watchpost/identity"
import { ProjectStore } from "@watchpost/projects/db"
import { ProjectIdSchema, type ProjectId } from "@watchpost/wire"
import { Effect, Option, Schema } from "effect"
import { CliError, Command, Flag } from "effect/cli"

import { printJson, requireOption, validationCheck } from "../cli.ts"

const project = Flag.String("project").pipe(Flag.withSchema(ProjectIdSchema))
const ruleOutput = AlertRuleSchema.pipe(
  Schema.encodeKeys({
    projectId: "project_id",
    throttleSeconds: "throttle_seconds",
    createdAt: "created_at",
  }),
)
const printRule = printJson(ruleOutput)
const printRules = printJson(Schema.Struct({ rules: Schema.Array(ruleOutput) }))

const EVENT_FREQUENCY_NEEDS_THRESHOLD = "--condition event_frequency 需要 --threshold"

const createConfig = {
  project,
  name: Flag.String("name").pipe(Flag.withSchema(AlertRuleNameSchema)),
  environment: Flag.String("environment").pipe(
    Flag.withSchema(EnvironmentNameSchema),
    Flag.optional,
  ),
  condition: Flag.Literals("condition", ALERT_CONDITION_VALUES).pipe(Flag.withDefault("new_issue")),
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
}

type CreateRuleFlags = Command.Command.Config.Infer<typeof createConfig>
type ConditionFlags = Pick<CreateRuleFlags, "condition" | "threshold" | "windowSeconds">

const conditionError = (input: ConditionFlags): string | undefined => {
  if (input.condition === "event_frequency") {
    return Option.isNone(input.threshold) ? EVENT_FREQUENCY_NEEDS_THRESHOLD : undefined
  }
  if (Option.isSome(input.threshold)) return "仅 --condition event_frequency 支持 --threshold"
  if (Option.isSome(input.windowSeconds))
    return "仅 --condition event_frequency 支持 --window-seconds"
  return undefined
}

const runCreate = Effect.fn("ops.createAlertRule")(function* (input: CreateRuleFlags) {
  const projects = yield* ProjectStore
  yield* projects.get(input.project).pipe(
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
  const parsedActions = yield* parseAlertActionSources(actions, {
    allowPrivateTargets: input.allowPrivateWebhook,
  })
  let condition: AlertCondition
  if (input.condition === "event_frequency") {
    const threshold = yield* requireOption(input.threshold, EVENT_FREQUENCY_NEEDS_THRESHOLD)
    condition = {
      type: input.condition,
      threshold,
      window_seconds: Option.getOrElse(input.windowSeconds, () => DEFAULT_ALERT_WINDOW_SECONDS),
    }
  } else {
    condition = { type: input.condition }
  }
  const alerts = yield* AlertStore
  const rule = yield* alerts.createRule({
    projectId: input.project,
    name: input.name,
    environment: input.environment,
    condition,
    throttleSeconds: input.throttleSeconds,
    enabled: true,
    actions: parsedActions,
  })
  yield* printRule(rule)
})

const create = Command.make("create", createConfig, (input) => runCreate(input)).pipe(
  validationCheck(conditionError),
  Command.withDescription("创建告警规则"),
)

const listAlertRules = Effect.fn("ops.listAlertRules")(function* (projectId: ProjectId) {
  const alerts = yield* AlertStore
  const rules = yield* alerts.rules(projectId)
  yield* printRules({ rules })
})

const list = Command.make("list", { project }, (input) => listAlertRules(input.project)).pipe(
  Command.withDescription("列出启用中的告警规则"),
)

export const alertRuleCommand = Command.make("alert-rule").pipe(
  Command.withDescription("管理告警规则"),
  Command.withSubcommands([create, list]),
)
