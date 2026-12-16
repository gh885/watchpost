import { ALERT_CONDITION_VALUES, AlertConditionSchema, AlertRuleSchema } from "@watchpost/alerts"
import { alertStoreLayer } from "@watchpost/alerts/db"
import { AlertStore } from "@watchpost/alerts/service"
import { ProjectIdSchema } from "@watchpost/projects"
import { Console, Effect, Option, Schema } from "effect"
import { Command, Flag } from "effect/cli"

import { logJson, runCli } from "./cli.ts"

const project = Flag.String("project").pipe(Flag.withSchema(ProjectIdSchema))
const printRule = logJson(AlertRuleSchema)

const create = Command.make(
  "create",
  {
    project,
    name: Flag.String("name"),
    condition: Flag.Literals("condition", ALERT_CONDITION_VALUES).pipe(
      Flag.withDefault("new_issue" as const),
    ),
    threshold: Flag.Int("threshold").pipe(Flag.optional),
    windowSeconds: Flag.Int("window-seconds").pipe(Flag.optional),
    throttleSeconds: Flag.Int("throttle-seconds").pipe(Flag.withDefault(300)),
    webhook: Flag.String("webhook").pipe(Flag.optional),
  },
  Effect.fn("ops.createAlertRule")(function* (input) {
    const rawCondition =
      input.condition === "event_frequency"
        ? {
            type: "event_frequency" as const,
            threshold: Option.getOrElse(input.threshold, () => 0),
            window_seconds: Option.getOrElse(input.windowSeconds, () => 3600),
          }
        : { type: input.condition }
    const condition = yield* Schema.decodeEffect(AlertConditionSchema)(rawCondition).pipe(
      Effect.orDie,
    )
    const rule = yield* (yield* AlertStore)
      .createRule({
        projectId: input.project,
        name: input.name,
        condition,
        throttleSeconds: input.throttleSeconds,
        enabled: true,
        actions: Option.match(input.webhook, {
          onNone: () => [],
          onSome: (url) => [{ type: "webhook" as const, url }],
        }),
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

runCli(Command.make("alert-rule").pipe(Command.withSubcommands([create, list])), alertStoreLayer)
