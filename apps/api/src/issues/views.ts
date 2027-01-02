import { CurrentActor, api } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/db"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

export const listSavedViews = HttpApiBuilder.handler(
  api,
  "issues",
  "listSavedViews",
  Effect.fn("issues.listViews")(function* ({ params: { projectId } }) {
    const store = yield* IssueStore
    const actor = yield* CurrentActor
    const views = yield* store.listViews(projectId, actor)
    return { views }
  }),
)

export const createSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "createSavedView",
  Effect.fn("issues.createView")(function* ({ params: { projectId }, payload }) {
    const store = yield* IssueStore
    const actor = yield* CurrentActor
    return yield* store.createView(projectId, actor, payload)
  }),
)

export const updateSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "updateSavedView",
  Effect.fn("issues.updateView")(function* ({ params: { projectId, viewId }, payload }) {
    const store = yield* IssueStore
    const actor = yield* CurrentActor
    return yield* store.updateView(projectId, actor, viewId, payload)
  }),
)

export const deleteSavedView = HttpApiBuilder.handler(
  api,
  "issues",
  "deleteSavedView",
  Effect.fn("issues.deleteView")(function* ({ params: { projectId, viewId } }) {
    const store = yield* IssueStore
    const actor = yield* CurrentActor
    return yield* store.deleteView(projectId, actor, viewId)
  }),
)
