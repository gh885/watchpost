import { CurrentActor, type SavedIssueViewInput } from "@watchpost/contract"
import type { IssueStore } from "@watchpost/issues/service"
import { Effect } from "effect"

import { requireProject } from "../auth/scopes.ts"

export const makeSavedViewHandlers = (store: IssueStore["Service"]) => ({
  listSavedViews: Effect.fn("issues.listViews")(function* () {
    const projectId = yield* requireProject("event:read")
    return { views: yield* store.listViews(projectId, yield* CurrentActor) }
  }),
  createSavedView: Effect.fn("issues.createView")(function* ({
    payload,
  }: {
    readonly payload: SavedIssueViewInput
  }) {
    const projectId = yield* requireProject("event:write")
    return yield* store.createView(projectId, yield* CurrentActor, payload)
  }),
  updateSavedView: Effect.fn("issues.updateView")(function* ({
    params,
    payload,
  }: {
    readonly params: { readonly viewId: string }
    readonly payload: SavedIssueViewInput
  }) {
    const projectId = yield* requireProject("event:write")
    yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
    return yield* store.updateView(projectId, yield* CurrentActor, params.viewId, payload)
  }),
  deleteSavedView: Effect.fn("issues.deleteView")(function* ({
    params,
  }: {
    readonly params: { readonly viewId: string }
  }) {
    const projectId = yield* requireProject("event:write")
    yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
    return {
      deleted: (yield* store.deleteView(projectId, yield* CurrentActor, params.viewId)).deleted,
    }
  }),
})
