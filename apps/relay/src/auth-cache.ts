import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Cache, Data, Duration, Effect, Exit, Layer, Metric } from "effect"

const AUTH_CACHE_CAPACITY = 4096
const authCacheLookups = Metric.counter("relay.auth_cache.lookups")
const authCacheMisses = Metric.counter("relay.auth_cache.misses")

class AuthCacheKey extends Data.Class<{
  readonly projectId: ProjectId
  readonly key: string
}> {}

export const cachedProjectAuthLayer = (ttlSeconds: number) =>
  Layer.effect(
    ProjectStore,
    Effect.gen(function* () {
      const base = yield* ProjectStore
      if (ttlSeconds <= 0) return base

      const ttl = Duration.seconds(ttlSeconds)
      const cache = yield* Cache.makeWith(
        (entry: AuthCacheKey) =>
          Metric.update(authCacheMisses, 1).pipe(
            Effect.andThen(base.authorize(entry.projectId, entry.key)),
          ),
        {
          capacity: AUTH_CACHE_CAPACITY,
          timeToLive: (exit) => (Exit.isSuccess(exit) ? ttl : Duration.zero),
        },
      )

      return ProjectStore.of({
        ...base,
        authorize: Effect.fn("CachedProjectStore.authorize")(function* (projectId, key) {
          yield* Metric.update(authCacheLookups, 1)
          return yield* Cache.get(cache, new AuthCacheKey({ projectId, key }))
        }),
      })
    }),
  )
