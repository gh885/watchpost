import { Db } from "@watchpost/postgres"
import { Effect, Layer } from "effect"

import type { EventTable } from "../event-table.ts"
import { IssueStore } from "../service.ts"
import { listIssues } from "./list/query.ts"
import {
  createSavedView,
  deleteIssue,
  deleteSavedView,
  forgetIssueReleases,
  getIssue,
  listIssueTags,
  listSavedViews,
  listStatusActivity,
  listTagValues,
  recordIssue,
  recordIssueRelease,
  setIssueAssignee,
  setIssuePriority,
  setIssueStatus,
  updateSavedView,
} from "./queries.ts"

export const issueStoreLayer = (events: EventTable) =>
  Layer.succeed(
    IssueStore,
    IssueStore.of({
      record: Effect.fn("IssueStore.record")(function* (input) {
        return yield* recordIssue(yield* Db, input)
      }),
      recordRelease: Effect.fn("IssueStore.recordRelease")(function* (input) {
        yield* recordIssueRelease(yield* Db, {
          issueId: input.issueId,
          releaseId: input.releaseId,
          environment: input.environment,
          timestamp: input.timestamp,
        })
      }),
      forgetReleases: Effect.fn("IssueStore.forgetReleases")(function* (releaseIds) {
        if (releaseIds.length === 0) return 0
        const removed = yield* forgetIssueReleases(yield* Db, releaseIds)
        return removed
      }),
      list: Effect.fn("IssueStore.list")(function* (projectId, options) {
        return yield* listIssues(yield* Db, events, projectId, options)
      }),
      tags: Effect.fn("IssueStore.tags")(function* (projectId, issueId, options) {
        return yield* listIssueTags(yield* Db, events, projectId, issueId, options)
      }),
      tagValues: Effect.fn("IssueStore.tagValues")(function* (projectId, key, search, limit) {
        return yield* listTagValues(yield* Db, events, projectId, key, search, limit)
      }),
      listViews: Effect.fn("IssueStore.listViews")(function* (projectId, ownerId) {
        return yield* listSavedViews(yield* Db, projectId, ownerId)
      }),
      createView: Effect.fn("IssueStore.createView")(function* (projectId, ownerId, input) {
        return yield* createSavedView(yield* Db, projectId, ownerId, input)
      }),
      updateView: Effect.fn("IssueStore.updateView")(function* (projectId, ownerId, viewId, input) {
        return yield* updateSavedView(yield* Db, projectId, ownerId, viewId, input)
      }),
      deleteView: Effect.fn("IssueStore.deleteView")(function* (projectId, ownerId, viewId) {
        return yield* deleteSavedView(yield* Db, projectId, ownerId, viewId)
      }),
      listStatusActivity: Effect.fn("IssueStore.listStatusActivity")(function* (...args) {
        return yield* listStatusActivity(yield* Db, ...args)
      }),
      get: Effect.fn("IssueStore.get")(function* (projectId, issueId, options) {
        return yield* getIssue(yield* Db, events, projectId, issueId, options)
      }),
      setStatus: Effect.fn("IssueStore.setStatus")(
        function* (projectId, issueId, status, actorId, resolution) {
          return yield* setIssueStatus(yield* Db, projectId, issueId, status, actorId, resolution)
        },
      ),
      delete: Effect.fn("IssueStore.delete")(function* (projectId, issueId, actorId) {
        return yield* deleteIssue(yield* Db, events, projectId, issueId, actorId)
      }),
      setPriority: Effect.fn("IssueStore.setPriority")(
        function* (projectId, issueId, priority, actorId) {
          return yield* setIssuePriority(yield* Db, projectId, issueId, priority, actorId)
        },
      ),
      setAssignee: Effect.fn("IssueStore.setAssignee")(
        function* (projectId, issueId, assigneeId, actorId) {
          return yield* setIssueAssignee(yield* Db, projectId, issueId, assigneeId, actorId)
        },
      ),
    }),
  )
