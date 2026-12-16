import { assert } from "@effect/vitest"
import { Clock, DateTime, Duration, Effect, Exit, Option } from "effect"

export const nowSeconds = Effect.map(DateTime.now, (now) => DateTime.toEpochMillis(now) / 1000)

export const waitUntil = <A>(
  label: string,
  probe: Effect.Effect<Option.Option<A>>,
  options?: { readonly timeoutMs?: number; readonly intervalMs?: number },
): Effect.Effect<A> =>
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

export const collectCursorPages = <Item, Cursor, E, R>(
  fetchPage: (
    cursor: Option.Option<Cursor>,
  ) => Effect.Effect<
    { readonly items: readonly Item[]; readonly nextCursor: Option.Option<Cursor> },
    E,
    R
  >,
  maxPages = 50,
): Effect.Effect<readonly Item[], E, R> =>
  Effect.gen(function* () {
    const collected: Item[] = []
    let cursor: Option.Option<Cursor> = Option.none()
    for (let page = 0; page < maxPages; page += 1) {
      const result = yield* fetchPage(cursor)
      collected.push(...result.items)
      if (Option.isNone(result.nextCursor)) return collected
      cursor = result.nextCursor
    }
    return yield* Effect.die(new Error("游标分页超过最大页数限制"))
  })

export const failOf = <A, E>(exit: Exit.Exit<A, E>): E => {
  if (!Exit.isFailure(exit)) throw new Error("期望失败 Exit，实际为成功")
  const fail = exit.cause.reasons.find((reason) => reason._tag === "Fail")
  if (fail === undefined) throw new Error("失败 Cause 中不存在 Fail 分支")
  return fail.error
}

export const expectSome = <A>(option: Option.Option<A> | undefined, message?: string): A => {
  assert.isDefined(option, message)
  assert.isTrue(Option.isSome(option), message)
  if (Option.isNone(option)) assert.fail(message ?? "期望 Option.Some")
  return option.value
}
