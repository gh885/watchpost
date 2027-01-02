import { Context, Effect, Layer, Semaphore } from "effect"

export class QuotaGate extends Context.Service<
  QuotaGate,
  {
    readonly withPermit: <A, E, R>(
      key: string,
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
  }
>()("watchpost/relay/QuotaGate") {
  static readonly layer = Layer.effect(
    QuotaGate,
    Effect.sync(() => {
      const locks = new Map<string, Semaphore.Semaphore>()
      return QuotaGate.of({
        withPermit: (key, effect) =>
          Effect.flatMap(
            Effect.sync(() => {
              let semaphore = locks.get(key)
              if (semaphore === undefined) {
                semaphore = Semaphore.makeUnsafe(1)
                locks.set(key, semaphore)
              }
              return semaphore
            }),
            (semaphore) => semaphore.withPermits(1)(effect),
          ),
      })
    }),
  )
}
