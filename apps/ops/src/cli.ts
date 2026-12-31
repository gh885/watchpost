import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { alertStoreLayer } from "@watchpost/alerts/db"
import { membershipStoreLayer } from "@watchpost/identity/db"
import { actionLogLayer } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { projectStoreLayer } from "@watchpost/projects/db"
import { databaseUrl } from "@watchpost/runtime"
import { configProviderLayer } from "@watchpost/runtime/provider"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { Console, Effect, Layer, type Option, Predicate, Schema } from "effect"
import { CliError, Command, Flag } from "effect/cli"

const OPS_VERSION = "0.0.0"

const platformLayer = Layer.mergeAll(NodeServices.layer, configProviderLayer, webCryptoLayer)

const databaseLayer = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
  Layer.provideMerge(platformLayer),
)

const opsLayer = Layer.mergeAll(
  membershipStoreLayer,
  alertStoreLayer,
  projectStoreLayer,
  actionLogLayer,
).pipe(Layer.provideMerge(databaseLayer))

export type OpsServices = Layer.Success<typeof opsLayer>

export const printJson = <S extends Schema.Top>(schema: S) => {
  const encode = Schema.encodeEffect(Schema.fromJsonString(schema))
  return (value: S["Type"]) => Effect.flatMap(encode(value), (line) => Console.log(line))
}

export const positiveIntSchema = Schema.Int.check(Schema.isGreaterThan(0))
export const uuidSchema = Schema.String.check(Schema.isUUID())

export const dryRunFlag = Flag.Boolean("dry-run").pipe(
  Flag.withDescription("仅预览，不执行变更"),
  Flag.withDefault(false),
)
export const yesFlag = Flag.Boolean("yes").pipe(
  Flag.withDescription("确认执行不可逆操作"),
  Flag.withDefault(false),
)

export const decodeCsv = <A, R>(
  itemSchema: Schema.Codec<A, string, R>,
  raw: string,
  label: string,
): Effect.Effect<A[], CliError.UserError, R> =>
  Effect.forEach(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== ""),
    (item) =>
      Schema.decodeEffect(itemSchema)(item).pipe(
        Effect.mapError(
          () => new CliError.UserError({ cause: item, userMessage: `无效的 ${label}: ${item}` }),
        ),
      ),
    { concurrency: 1 },
  )

export const requireOption = <A>(
  value: Option.Option<A>,
  message: string,
): Effect.Effect<A, CliError.UserError> =>
  Effect.fromOption(value, () => new CliError.UserError({ cause: message, userMessage: message }))

const readErrorText = (error: object): string | undefined => {
  if ("reason" in error && typeof error.reason === "string" && error.reason !== "")
    return error.reason
  if ("detail" in error && typeof error.detail === "string" && error.detail !== "")
    return error.detail
  if ("message" in error && typeof error.message === "string" && error.message !== "") {
    return error.message
  }
  return undefined
}

const describeError = (error: unknown): string => {
  if (typeof error === "string" && error !== "") return error
  if (Predicate.isObject(error)) {
    return readErrorText(error) ?? "命令执行失败"
  }
  return "命令执行失败"
}

export const withCliError = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, CliError.CliError, R> =>
  effect.pipe(
    Effect.mapError((error) =>
      CliError.isCliError(error)
        ? error
        : new CliError.UserError({ cause: error, userMessage: describeError(error) }),
    ),
  )

export const validationCheck = <Input>(validate: (input: NoInfer<Input>) => string | undefined) =>
  Command.validate((input: Input) => {
    const message = validate(input)
    return message === undefined
      ? Effect.void
      : Effect.fail(new CliError.ValidationError({ message }))
  })

export const runCli = <Name extends string, Input, ContextInput, E>(
  command: Command.Command<Name, Input, ContextInput, E, OpsServices>,
) => {
  NodeRuntime.runMain(
    withCliError(Command.run(command, { version: OPS_VERSION }).pipe(Effect.provide(opsLayer))),
  )
}
