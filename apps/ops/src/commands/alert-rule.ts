import {
  ALERT_CONDITION_VALUES,
  AlertConditionSchema,
  AlertRuleSchema,
  DEFAULT_ALERT_WINDOW_SECONDS,
  EnvironmentNameSchema,
  type AlertAction,
} from "@watchpost/alerts"
import { alertStoreLayer } from "@watchpost/alerts/db"
import { AlertStore, validateWebhookUrl } from "@watchpost/alerts/service"
import { ProjectIdSchema } from "@watchpost/projects"
import { projectStoreLayer } from "@watchpost/projects/db"
import { ProjectStore } from "@watchpost/projects/service"
import { Console, Effect, Layer, Option, Schema } from "effect"
import { Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

import { EmailSchema, logJson, runCli } from "../cli.ts"

const project = Flag.String("project").pipe(Flag.withSchema(ProjectIdSchema))
const nonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const printRule = logJson(AlertRuleSchema)

const create = Command.make(
  "create",
  {
    project,
    name: Flag.String("name").pipe(Flag.withSchema(Schema.NonEmptyString)),
    environment: Flag.String("environment").pipe(
      Flag.withSchema(EnvironmentNameSchema),
      Flag.optional,
    ),
    condition: Flag.Literals("condition", ALERT_CONDITION_VALUES).pipe(
      Flag.withDefault("new_issue" as const),
    ),
    threshold: Flag.Int("threshold").pipe(Flag.optional),
    windowSeconds: Flag.Int("window-seconds").pipe(Flag.optional),
    throttleSeconds: Flag.Int("throttle-seconds").pipe(
      Flag.withSchema(nonNegativeInt),
      Flag.withDefault(300),
    ),
    webhook: Flag.String("webhook").pipe(Flag.optional),
    email: Flag.String("email").pipe(Flag.withSchema(EmailSchema), Flag.optional),
    allowPrivateWebhook: Flag.Boolean("allow-private-webhook"),
  },
  Effect.fn("ops.createAlertRule")(function* (input) {
    yield* (yield* ProjectStore).get(input.project).pipe(Effect.orDie)
    if (Option.isSome(input.webhook)) {
      yield* validateWebhookUrl(input.webhook.value, {
        allowPrivateTargets: input.allowPrivateWebhook,
      }).pipe(Effect.orDie)
    }
    const rawCondition =
      input.condition === "event_frequency"
        ? {
            type: "event_frequency" as const,
            threshold: Option.getOrElse(input.threshold, () => 0),
            window_seconds: Option.getOrElse(
              input.windowSeconds,
              () => DEFAULT_ALERT_WINDOW_SECONDS,
            ),
          }
        : { type: input.condition }
    const condition = yield* Schema.decodeEffect(AlertConditionSchema)(rawCondition).pipe(
      Effect.orDie,
    )
    const actions: AlertAction[] = []
    if (Option.isSome(input.webhook)) {
      actions.push({ type: "webhook", url: input.webhook.value })
    }
    if (Option.isSome(input.email)) {
      actions.push({ type: "email", to: input.email.value })
    }
    const rule = yield* (yield* AlertStore)
      .createRule({
        projectId: input.project,
        name: input.name,
        environment: input.environment,
        condition,
        throttleSeconds: input.throttleSeconds,
        enabled: true,
        actions,
      })
      .pipe(Effect.orDie)
    yield* printRule(rule)
  }),
)

const list = Command.make(
  "list",
  { project },
  Effect.fn("ops.listAlertRules")(function* ({ project: projectId }) {
    const rules = yield* (yield* AlertStore).rules(projectId).pipe(Effect.orDie)
    yield* Effect.forEach(rules, printRule, { discard: true, concurrency: 1 })
    yield* Console.log(`${rules.length} 条启用中的规则`)
  }),
)

runCli(
  Command.make("alert-rule").pipe(Command.withSubcommands([create, list])),
  Layer.mergeAll(
    alertStoreLayer,
    projectStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  ),
)
