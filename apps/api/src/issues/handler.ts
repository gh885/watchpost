import { CurrentActor, CurrentProject, api } from "@watchpost/contract"
import { AttachmentStore, EventStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import { ActionLog, IssueStore } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { PageSize, eventFilters } from "../http/pagination.ts"
import { resolveReadableIssue } from "./access.ts"
import { getIssueTagKeys, getIssueTagValues, listIssueTags } from "./tags.ts"
import {
  deleteIssue,
  setIssueAssignee,
  setIssuePriority,
  setIssueStatus,
  setIssuesPriority,
  setIssuesStatus,
} from "./triage.ts"
import { createSavedView, deleteSavedView, listSavedViews, updateSavedView } from "./views.ts"

const opt = Option.fromUndefinedOr

export const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  Effect.gen(function* () {
    const store = yield* IssueStore
    const actionLog = yield* ActionLog
    const events = yield* EventStore
    const attachments = yield* AttachmentStore
    const feedback = yield* UserFeedbackStore
    const releases = yield* ReleaseStore
    const database = yield* Database
    const pageSize = yield* PageSize

    return handlers.handleAll({
      getIssueTagKeys,
      getIssueTagValues,
      listIssueTags,
      createSavedView,
      deleteSavedView,
      listSavedViews,
      updateSavedView,
      deleteIssue,
      setIssueAssignee,
      setIssuePriority,
      setIssueStatus,
      setIssuesPriority,
      setIssuesStatus,
      listIssues: Effect.fn("issues.list")(function* ({ query }) {
        const projectId = yield* CurrentProject
        const environment = Option.filter(opt(query.environment), (value) => value !== "")
        const release = yield* Option.match(opt(query.release), {
          onNone: () => Effect.succeedNone,
          onSome: (version) => releases.find(projectId, version),
        })
        if (Option.isNone(release) && query.release !== undefined) {
          return { issues: [], nextCursor: Option.none() }
        }
        const issues = yield* store.list(projectId, {
          status: opt(query.status),
          releaseId: release,
          search: opt(query.search),
          level: opt(query.level),
          environments: [...(query.environments ?? []), ...Option.toArray(environment)],
          sort: opt(query.sort),
          trend: opt(query.trend),
          start: opt(query.start),
          end: opt(query.end),
          cursor: opt(query.cursor),
          limit: query.limit ?? pageSize,
        })
        return { issues: issues.items, nextCursor: issues.nextCursor }
      }),
      mergeIssues: Effect.fn("issues.merge")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const actorId = yield* CurrentActor
        const ids = [...new Set(payload.issueIds)]
        yield* Effect.annotateCurrentSpan({ issueIds: ids.length })
        // fallow-ignore-next-line security-sink -- Issue 合并按 UUID 列表迁移记录，不做对象递归合并
        return yield* database.transaction(store.merge(projectId, ids, actorId))
      }),
      listMergedIssues: Effect.fn("issues.listMerged")(function* ({ params }) {
        const projectId = yield* CurrentProject
        const issueId = yield* store.resolveId(projectId, params.issueId)
        yield* Effect.annotateCurrentSpan({ issueId })
        return { merged: yield* store.listMerged(projectId, issueId) }
      }),
      unmergeIssue: Effect.fn("issues.unmerge")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        const actorId = yield* CurrentActor
        yield* Effect.annotateCurrentSpan({
          issueId: params.issueId,
          mergedIssueId: payload.mergedIssueId,
        })
        return yield* database.transaction(
          Effect.gen(function* () {
            const issueId = yield* store.resolveId(projectId, params.issueId)
            return yield* store.unmerge(projectId, issueId, payload.mergedIssueId, actorId)
          }),
        )
      }),
      selectIssueEvent: Effect.fn("issues.selectEvent")(function* ({ params, query }) {
        const projectId = yield* CurrentProject
        const issueId = yield* store.resolveId(projectId, params.issueId)
        yield* Effect.annotateCurrentSpan({ issueId, eventId: query.eventId })
        return yield* events.selectIssueEvent(projectId, issueId, {
          ...eventFilters(query),
          query: opt(query.query),
          eventId: opt(query.eventId),
        })
      }),
      listIssueActivity: Effect.fn("issues.activity")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        const page = yield* actionLog.listForIssue(
          projectId,
          issueId,
          query.limit ?? pageSize,
          opt(query.cursor),
        )
        return { activities: page.items, nextCursor: page.nextCursor }
      }),
      listIssueOccurrences: Effect.fn("issues.occurrences")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        const page = yield* store.listOccurrences(projectId, issueId, {
          ...eventFilters(query),
          cursor: opt(query.cursor),
          limit: query.limit ?? pageSize,
        })
        return { occurrences: page.items, nextCursor: page.nextCursor }
      }),
      listIssueAttachments: Effect.fn("issues.attachments")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        const [page, total] = yield* Effect.all(
          [
            attachments.listByIssue(projectId, issueId, {
              cursor: opt(query.cursor),
              limit: query.limit ?? pageSize,
            }),
            attachments.countByIssue(projectId, issueId),
          ],
          { concurrency: 2 },
        )
        return { attachments: page.items, total, nextCursor: page.nextCursor }
      }),
      listIssueFeedback: Effect.fn("issues.feedback")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        const [page, total] = yield* Effect.all(
          [
            feedback.list(projectId, {
              status: Option.none(),
              environment: Option.none(),
              issueId: Option.some(issueId),
              eventId: Option.none(),
              query: Option.none(),
              start: Option.none(),
              end: Option.none(),
              cursor: opt(query.cursor),
              limit: query.limit ?? pageSize,
            }),
            feedback.countByIssue(projectId, issueId),
          ],
          { concurrency: 2 },
        )
        return { feedback: page.items, total, nextCursor: page.nextCursor }
      }),
      getIssue: Effect.fn("issues.get")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        return yield* store.get(projectId, issueId, {
          ...eventFilters(query),
          trend: opt(query.trend),
        })
      }),
    })
  }),
)
