import { CurrentActor, api } from "@watchpost/contract"
import { AttachmentStore, EventStore, UserFeedbackStore } from "@watchpost/eventstore/db"
import { ActionLog, IssueStore } from "@watchpost/issues/db"
import { Database } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/db"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { PageSize, eventFilters } from "../http/pagination.ts"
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
      listIssues: Effect.fn("issues.list")(function* ({ params: { projectId }, query }) {
        const environment = Option.filter(
          Option.fromUndefinedOr(query.environment),
          (value) => value !== "",
        )
        const release = yield* Option.match(Option.fromUndefinedOr(query.release), {
          onNone: () => Effect.succeedNone,
          onSome: (version) =>
            releases
              .find(projectId, version)
              .pipe(Effect.map(Option.map((id) => ({ id, version })))),
        })
        if (Option.isNone(release) && query.release !== undefined) {
          return { issues: [], nextCursor: Option.none() }
        }
        const issues = yield* store.list(projectId, {
          status: Option.fromUndefinedOr(query.status),
          release,
          search: Option.fromUndefinedOr(query.search),
          level: Option.fromUndefinedOr(query.level),
          environments: (query.environments ?? []).concat(Option.toArray(environment)),
          sort: Option.fromUndefinedOr(query.sort),
          trend: Option.fromUndefinedOr(query.trend),
          start: Option.fromUndefinedOr(query.start),
          end: Option.fromUndefinedOr(query.end),
          cursor: Option.fromUndefinedOr(query.cursor),
          limit: query.limit ?? pageSize,
        })
        return { issues: issues.items, nextCursor: issues.nextCursor }
      }),
      mergeIssues: Effect.fn("issues.merge")(function* ({ params: { projectId }, payload }) {
        const actorId = yield* CurrentActor
        const ids = [...new Set(payload.issueIds)]
        yield* Effect.annotateCurrentSpan({ issueIds: ids.length })
        // fallow-ignore-next-line security-sink -- Issue 合并按 UUID 列表迁移记录，不做对象递归合并
        return yield* database.transaction(store.merge(projectId, ids, actorId))
      }),
      listMergedIssues: Effect.fn("issues.listMerged")(function* ({
        params: { projectId, issueId: rawIssueId },
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        yield* Effect.annotateCurrentSpan({ issueId })
        return { merged: yield* store.listMerged(projectId, issueId) }
      }),
      unmergeIssue: Effect.fn("issues.unmerge")(function* ({
        params: { projectId, issueId: rawIssueId },
        payload,
      }) {
        const actorId = yield* CurrentActor
        yield* Effect.annotateCurrentSpan({ mergedIssueId: payload.mergedIssueId })
        return yield* database.transaction(
          Effect.gen(function* () {
            const issueId = yield* store.resolveId(projectId, rawIssueId)
            return yield* store.unmerge(projectId, issueId, payload.mergedIssueId, actorId)
          }),
        )
      }),
      selectIssueEvent: Effect.fn("issues.selectEvent")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        yield* Effect.annotateCurrentSpan({ issueId, eventId: query.eventId })
        return yield* events.selectIssueEvent(projectId, issueId, {
          ...eventFilters(query),
          query: Option.fromUndefinedOr(query.query),
          eventId: Option.fromUndefinedOr(query.eventId),
        })
      }),
      listIssueActivity: Effect.fn("issues.activity")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        const page = yield* actionLog.listForIssue(
          projectId,
          issueId,
          query.limit ?? pageSize,
          Option.fromUndefinedOr(query.cursor),
        )
        return { activities: page.items, nextCursor: page.nextCursor }
      }),
      listIssueOccurrences: Effect.fn("issues.occurrences")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        const page = yield* store.listOccurrences(projectId, issueId, {
          ...eventFilters(query),
          cursor: Option.fromUndefinedOr(query.cursor),
          limit: query.limit ?? pageSize,
        })
        return { occurrences: page.items, nextCursor: page.nextCursor }
      }),
      listIssueAttachments: Effect.fn("issues.attachments")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        const [page, total] = yield* Effect.all(
          [
            attachments.listByIssue(projectId, issueId, {
              cursor: Option.fromUndefinedOr(query.cursor),
              limit: query.limit ?? pageSize,
            }),
            attachments.countByIssue(projectId, issueId),
          ],
          { concurrency: 2 },
        )
        return { attachments: page.items, total, nextCursor: page.nextCursor }
      }),
      listIssueFeedback: Effect.fn("issues.feedback")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        const [page, total] = yield* Effect.all(
          [
            feedback.list(projectId, {
              status: Option.none(),
              environments: [],
              issueId: Option.some(issueId),
              eventId: Option.none(),
              query: Option.none(),
              start: Option.none(),
              end: Option.none(),
              cursor: Option.fromUndefinedOr(query.cursor),
              limit: query.limit ?? pageSize,
            }),
            feedback.countByIssue(projectId, issueId),
          ],
          { concurrency: 2 },
        )
        return { feedback: page.items, total, nextCursor: page.nextCursor }
      }),
      getIssue: Effect.fn("issues.get")(function* ({
        params: { projectId, issueId: rawIssueId },
        query,
      }) {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        return yield* store.get(projectId, issueId, {
          ...eventFilters(query),
          trend: Option.fromUndefinedOr(query.trend),
        })
      }),
    })
  }),
)
