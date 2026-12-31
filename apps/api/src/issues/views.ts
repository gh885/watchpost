import { CurrentActor, CurrentProject, api } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/service"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

export const listSavedViews = HttpApiBuilder.handler(
  api,
  "issues",
  "listSavedViews",
  Effect.fn("issues.listViews")(function* () {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    return { views: yield* store.listViews(projectId, yield* CurrentActor) }
  }),
)

export const createSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "createSavedView",
  Effect.fn("issues.createView")(function* ({ payload }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    return yield* store.createView(projectId, yield* CurrentActor, payload)
  }),
)

export const updateSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "updateSavedView",
  Effect.fn("issues.updateView")(function* ({ params, payload }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
    return yield* store.updateView(projectId, yield* CurrentActor, params.viewId, payload)
  }),
)

export const deleteSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "deleteSavedView",
  Effect.fn("issues.deleteView")(function* ({ params }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
    return yield* store.deleteView(projectId, yield* CurrentActor, params.viewId)
  }),
)
