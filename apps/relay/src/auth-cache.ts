import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Cache, Data, Duration, Effect, Exit, Layer } from "effect"

const AUTH_CACHE_CAPACITY = 4096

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
        (entry: AuthCacheKey) => base.authorize(entry.projectId, entry.key),
        {
          capacity: AUTH_CACHE_CAPACITY,
          timeToLive: (exit) => (Exit.isSuccess(exit) ? ttl : Duration.zero),
        },
      )

      return ProjectStore.of({
        ...base,
        authorize: Effect.fn("CachedProjectStore.authorize")(function* (projectId, key) {
          return yield* Cache.get(cache, new AuthCacheKey({ projectId, key }))
        }),
      })
    }),
  )
