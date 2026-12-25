import { assert } from "@effect/vitest"
import { DateTime, Duration, Effect, Option, Record, Result, Schedule, Schema } from "effect"

export type SyncSchema = Schema.Top & { readonly DecodingServices: never }

export const nowSeconds = Effect.map(DateTime.now, (now) => DateTime.toEpochMillis(now) / 1000)

export const waitUntil = <A, E = never, R = never>(
  label: string,
  probe: Effect.Effect<Option.Option<A>, E, R>,
  options?: {
    readonly timeoutMs?: number
    readonly intervalMs?: number
    readonly diagnose?: Effect.Effect<string, never, R>
  },
): Effect.Effect<A, E, R> => {
  const timeoutMs = options?.timeoutMs ?? 15_000
  const intervalMs = options?.intervalMs ?? 50
  return probe.pipe(
    Effect.repeat({
      schedule: Schedule.spaced(Duration.millis(intervalMs)),
      until: Option.isSome,
    }),
    Effect.timeoutOption(Duration.millis(timeoutMs)),
    Effect.flatMap((result) =>
      Option.match(Option.flatten(result), {
        onNone: () =>
          options?.diagnose === undefined
            ? Effect.die(new Error(`等待 ${label} 超时（${String(timeoutMs)}ms）`))
            : Effect.flatMap(
                options.diagnose.pipe(Effect.catchDefect(() => Effect.succeed("诊断采集失败"))),
                (detail) =>
                  Effect.die(new Error(`等待 ${label} 超时（${String(timeoutMs)}ms）：${detail}`)),
              ),
        onSome: Effect.succeed,
      }),
    ),
  )
}

export const expectSome = <A>(option: Option.Option<A>, message?: string): A => {
  if (Option.isNone(option)) assert.fail(message ?? "期望 Option.Some")
  return option.value
}

export const expectFailure = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  message?: string,
): Effect.Effect<E, never, R> =>
  Effect.flatMap(Effect.result(effect), (result) =>
    Result.match(result, {
      onFailure: Effect.succeed,
      onSuccess: () => Effect.sync(() => assert.fail(message ?? "期望 Effect 返回业务失败")),
    }),
  )

export const collectCursorPages = <Item, Cursor, E = never, R = never>(
  fetchPage: (
    cursor: Option.Option<Cursor>,
  ) => Effect.Effect<
    { readonly items: readonly Item[]; readonly nextCursor: Option.Option<Cursor> },
    E,
    R
  >,
  maxPages = 20,
): Effect.Effect<Item[], E, R> =>
  Effect.gen(function* () {
    const collected: Item[] = []
    let cursor: Option.Option<Cursor> = Option.none()
    for (let page = 0; page < maxPages; page += 1) {
      const current = yield* fetchPage(cursor)
      collected.push(...current.items)
      if (Option.isNone(current.nextCursor)) return collected
      cursor = current.nextCursor
    }
    return assert.fail(`游标分页超过最大页数 ${String(maxPages)}`)
  })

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
