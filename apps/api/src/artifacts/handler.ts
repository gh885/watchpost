import type { BundleEntry, BundleSummary } from "@watchpost/artifacts"
import { ArtifactStore } from "@watchpost/artifacts/service"
import { api, type ArtifactBundle, type ArtifactBundleFile } from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireFound, requireProject } from "../auth/scopes.ts"
import { pagedQuery } from "../http/pagination.ts"

const view = (bundle: BundleSummary): ArtifactBundle => ({
  ...bundle,
  release: Option.fromNullishOr(bundle.release),
  dist: Option.fromNullishOr(bundle.dist),
  debugIds: [...bundle.debugIds],
})

const fileView = (file: BundleEntry): ArtifactBundleFile => ({
  ...file,
  debugId: Option.fromNullishOr(file.debugId),
})

export const artifactsHandlers = HttpApiBuilder.group(api, "artifacts", (handlers) =>
  Effect.gen(function* () {
    const store = yield* ArtifactStore

    return handlers.handleAll({
      listArtifactBundles: Effect.fn("artifacts.listBundles")(function* ({ query }) {
        const projectId = yield* requireProject("project:read")
        const listed = yield* store.listBundles({ projectId, ...pagedQuery(query, 25) })
        return { bundles: listed.bundles.map(view), nextCursor: listed.nextCursor }
      }),
      getArtifactBundle: Effect.fn("artifacts.getBundle")(function* ({ params }) {
        const projectId = yield* requireProject("project:read")
        const bundle = yield* requireFound(
          store.bundleDetail(projectId, params.bundleId),
          "产物不存在",
        )
        return { bundle: view(bundle.summary), files: bundle.entries.map(fileView) }
      }),
      deleteArtifactBundle: Effect.fn("artifacts.deleteBundle")(function* ({ params }) {
        const projectId = yield* requireProject("project:write")
        const deleted = yield* store.deleteBundle(projectId, params.bundleId)
        if (!deleted) return yield* new NotFoundError({ detail: "产物不存在" })
        return { deleted }
      }),
    })
  }),
)
