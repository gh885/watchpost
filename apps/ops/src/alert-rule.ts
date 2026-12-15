import { NodeRuntime, NodeServices } from "@effect/platform-node"
import {
  ALERT_CONDITION_VALUES,
  AlertConditionSchema,
  AlertRuleSchema,
  type AlertCondition,
  type AlertRule,
} from "@watchpost/alerts"
import { alertStoreLayer as alerts } from "@watchpost/alerts/db"
import { AlertStore } from "@watchpost/alerts/service"
import { databaseUrl } from "@watchpost/config"
import { live as postgres } from "@watchpost/postgres"
import { ProjectIdSchema } from "@watchpost/projects"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Command, Flag } from "effect/cli"

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const projectFlag = Flag.String("project").pipe(Flag.withSchema(ProjectIdSchema))

const conditionFlag = Flag.Literals("condition", ALERT_CONDITION_VALUES).pipe(
  Flag.withDefault("new_issue" as const),
)

const asCondition = (input: {
  readonly condition: (typeof ALERT_CONDITION_VALUES)[number]
  readonly threshold: Option.Option<number>
  readonly windowSeconds: Option.Option<number>
}): AlertCondition => {
  if (input.condition !== "event_frequency") {
    return { type: input.condition === "regression" ? "regression" : "new_issue" }
  }
  const threshold = Option.getOrElse(input.threshold, () => 0)
  const windowSeconds = Option.getOrElse(input.windowSeconds, () => 3600)
  return { type: "event_frequency", threshold, window_seconds: windowSeconds }
}

const print = (rule: AlertRule) =>
  Effect.flatMap(Schema.encodeEffect(Schema.fromJsonString(AlertRuleSchema))(rule), (line) =>
    Console.log(line),
  )

const create = Command.make(
  "create",
  {
    project: projectFlag,
    name: Flag.String("name"),
    condition: conditionFlag,
    threshold: Flag.Int("threshold").pipe(Flag.optional),
    windowSeconds: Flag.Int("window-seconds").pipe(Flag.optional),
    throttleSeconds: Flag.Int("throttle-seconds").pipe(Flag.withDefault(300)),
    webhook: Flag.String("webhook").pipe(Flag.optional),
  },
  Effect.fn("ops.createAlertRule")(function* (input) {
    const store = yield* AlertStore
    const parsed = yield* Schema.decodeEffect(AlertConditionSchema)(
      asCondition({
        condition: input.condition,
        threshold: input.threshold,
        windowSeconds: input.windowSeconds,
      }),
    ).pipe(Effect.orDie)
    const rule = yield* store
      .createRule({
        projectId: input.project,
        name: input.name,
        condition: parsed,
        throttleSeconds: input.throttleSeconds,
        enabled: true,
        actions: Option.match(input.webhook, {
          onNone: () => [],
          onSome: (url) => [{ type: "webhook" as const, url }],
        }),
      })
      .pipe(Effect.orDie)
    yield* print(rule)
  }),
)

const list = Command.make(
  "list",
  { project: projectFlag },
  Effect.fn("ops.listAlertRules")(function* ({ project }) {
    const store = yield* AlertStore
    const rules = yield* store.rules(project).pipe(Effect.orDie)
    yield* Effect.forEach(rules, print, { discard: true, concurrency: 1 })
    yield* Console.log(`${rules.length} 条启用中的规则`)
    return yield* Effect.void
  }),
)

const program = Command.make("alert-rule").pipe(Command.withSubcommands([create, list]))

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
  alerts,
)

NodeRuntime.runMain(program.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers)))
