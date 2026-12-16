import { assert } from "@effect/vitest"
import { Clock, DateTime, Duration, Effect, Option, Record, Schema } from "effect"

export type SyncSchema = Schema.Top & { readonly DecodingServices: never }

export const nowSeconds = Effect.map(DateTime.now, (now) => DateTime.toEpochMillis(now) / 1000)

export const waitUntil = <A, E = never, R = never>(
  label: string,
  probe: Effect.Effect<Option.Option<A>, E, R>,
  options?: { readonly timeoutMs?: number; readonly intervalMs?: number },
): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    const timeoutMs = options?.timeoutMs ?? 15_000
    const intervalMs = options?.intervalMs ?? 50
    const deadline = (yield* Clock.currentTimeMillis) + timeoutMs
    while ((yield* Clock.currentTimeMillis) < deadline) {
      const value = yield* probe
      if (Option.isSome(value)) return value.value
      yield* Effect.sleep(Duration.millis(intervalMs))
    }
    return yield* Effect.die(new Error(`等待 ${label} 超时`))
  })

export const expectSome = <A>(option: Option.Option<A> | undefined, message?: string): A => {
  assert.isDefined(option, message)
  assert.isTrue(Option.isSome(option), message)
  if (Option.isNone(option)) assert.fail(message ?? "期望 Option.Some")
  return option.value
}

export const makeDecoder =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (input: I): A =>
    Option.getOrThrow(Schema.decodeOption(schema)(input))

export const listSchema = <const K extends string, S extends SyncSchema>(key: K, item: S) =>
  Schema.Struct(Record.singleton(key, Schema.Array(item)))

export const decodeJson = <S extends SyncSchema>(
  schema: S,
  text: string,
): Effect.Effect<S["Type"]> =>
  Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(Effect.orDie)
