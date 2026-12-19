import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { live as postgres } from "@watchpost/postgres"
import { databaseUrl } from "@watchpost/runtime"
import { configProviderLayer } from "@watchpost/runtime/provider"
import { Console, Effect, Layer, Schema } from "effect"
import { Command } from "effect/cli"

export const EmailSchema = Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+$/u))

const baseLayer = Layer.mergeAll(
  NodeServices.layer,
  configProviderLayer,
  Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
    Layer.orDie,
    Layer.provide([NodeServices.layer, configProviderLayer]),
  ),
)

export type BaseServices = Layer.Success<typeof baseLayer>

export const logJson = <S extends Schema.Encoder<unknown>>(schema: S) => {
  const encode = Schema.encodeEffect(Schema.fromJsonString(schema))
  return (value: S["Type"]) => Effect.flatMap(encode(value), (line) => Console.log(line))
}

export const decodeCsv = <S extends Schema.Top>(itemSchema: S, raw: string) => {
  const items: unknown = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "")
  return Schema.decodeUnknownEffect(Schema.Array(itemSchema))(items).pipe(Effect.orDie)
}

export function runCli<Name extends string, Input, ContextInput, E>(
  command: Command.Command<Name, Input, ContextInput, E, BaseServices>,
): void
export function runCli<Name extends string, Input, ContextInput, E, Extra>(
  command: Command.Command<Name, Input, ContextInput, E, BaseServices | Extra>,
  extraLayer: Layer.Layer<Extra, never, BaseServices>,
): void
export function runCli<E>(
  command: Command.Command<string, unknown, unknown, E, BaseServices>,
  extraLayer?: Layer.Layer<never, never, BaseServices>,
) {
  const layers = extraLayer === undefined ? baseLayer : Layer.provideMerge(extraLayer, baseLayer)
  NodeRuntime.runMain(command.pipe(Command.run({ version: "0.0.0" }), Effect.provide(layers)))
}
