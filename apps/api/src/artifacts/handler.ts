import { ArtifactStore } from "@watchpost/artifacts/service"
import { CurrentProject, api } from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireFound } from "../auth/scopes.ts"
import { pagedQuery } from "../http/pagination.ts"

export const artifactsHandlers = HttpApiBuilder.group(api, "artifacts", (handlers) =>
  Effect.gen(function* () {
    const store = yield* ArtifactStore

    return handlers.handleAll({
      listArtifactBundles: Effect.fn("artifacts.listBundles")(function* ({ query }) {
        const projectId = yield* CurrentProject
        const page = yield* store.listBundles({ projectId, ...pagedQuery(query, 25) })
        return { bundles: page.items, nextCursor: page.nextCursor }
      }),
      getArtifactBundle: Effect.fn("artifacts.getBundle")(function* ({ params }) {
        const projectId = yield* CurrentProject
        return yield* requireFound(store.bundleDetail(projectId, params.bundleId), "产物不存在")
      }),
      deleteArtifactBundle: Effect.fn("artifacts.deleteBundle")(function* ({ params }) {
        const projectId = yield* CurrentProject
        const deleted = yield* store.deleteBundle(projectId, params.bundleId)
        if (!deleted) return yield* new NotFoundError({ detail: "产物不存在" })
        return { deleted }
      }),
    })
  }),
)
