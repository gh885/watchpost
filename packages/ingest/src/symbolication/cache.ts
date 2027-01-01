import { loadBundle } from "@watchpost/artifacts"
import type { ArtifactError, ArtifactStore } from "@watchpost/artifacts/db"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Cache, Data, Duration, Effect, Exit, Option } from "effect"

import { type BundleResolution, resolveSourcemap } from "./symbolicate.ts"

const CACHE_CAPACITY = 256
const RESOLVED_TTL = Duration.minutes(5)
const MISSING_BUNDLE_TTL = Duration.seconds(10)
const INVALID_SOURCEMAP_TTL = Duration.seconds(60)

class SymbolicationCacheKey extends Data.Class<{
  readonly projectId: ProjectId
  readonly debugId: string
}> {}

const ttlForResolution = (resolution: BundleResolution): Duration.Duration => {
  if (resolution.kind === "resolved") return RESOLVED_TTL
  if (resolution.kind === "bundle_missing") return MISSING_BUNDLE_TTL
  return INVALID_SOURCEMAP_TTL
}

export type SymbolicationCache = {
  readonly get: (
    projectId: ProjectId,
    debugId: string,
  ) => Effect.Effect<BundleResolution, ArtifactError>
}

export const makeSymbolicationCache = (
  artifacts: ArtifactStore["Service"],
): Effect.Effect<SymbolicationCache, never, Db> =>
  Effect.map(
    Cache.makeWith(
      Effect.fn("symbolication.loadBundle")(function* (entry: SymbolicationCacheKey) {
        const bundles = yield* artifacts.bundlesForDebugIds(entry.projectId, [entry.debugId])
        const matched = bundles.find((item) => item.debugId === entry.debugId)
        const loaded = matched === undefined ? Option.none() : loadBundle(matched.content)
        return resolveSourcemap(entry.debugId, loaded)
      }),
      {
        capacity: CACHE_CAPACITY,
        timeToLive: (exit) => (Exit.isSuccess(exit) ? ttlForResolution(exit.value) : Duration.zero),
      },
    ),
    (cache): SymbolicationCache => ({
      get: (projectId, debugId) =>
        Cache.get(cache, new SymbolicationCacheKey({ projectId, debugId })),
    }),
  )
