import { CurrentActor, api, type IssueId, type ProjectId } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { InvalidError } from "@watchpost/failure"
import { MembershipStore } from "@watchpost/identity/service"
import {
  ActionLog,
  IssueStore,
  type IssueError,
  type IssueIgnoreInput,
} from "@watchpost/issues/service"
import { Database, type Db } from "@watchpost/postgres"
import { ProjectStore } from "@watchpost/projects/service"
import { ReleaseStore } from "@watchpost/releases/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireProject } from "../auth/scopes.ts"
import { PageSize, eventFilters } from "../http/pagination.ts"

const opt = Option.fromUndefinedOr

const ignoreInput = (payload: {
  readonly ignoreDuration?: number
  readonly ignoreCount?: number
  readonly ignoreWindow?: number
  readonly ignoreUserCount?: number
  readonly ignoreUserWindow?: number
}): Option.Option<IssueIgnoreInput> =>
  payload.ignoreDuration === undefined &&
  payload.ignoreCount === undefined &&
  payload.ignoreWindow === undefined &&
  payload.ignoreUserCount === undefined &&
  payload.ignoreUserWindow === undefined
    ? Option.none()
    : Option.some({
        duration: opt(payload.ignoreDuration),
        count: opt(payload.ignoreCount),
        window: opt(payload.ignoreWindow),
        userCount: opt(payload.ignoreUserCount),
        userWindow: opt(payload.ignoreUserWindow),
      })

export const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  Effect.gen(function* () {
    const store = yield* IssueStore
    const actionLog = yield* ActionLog
    const events = yield* EventStore
    const releases = yield* ReleaseStore
    const projects = yield* ProjectStore
    const memberships = yield* MembershipStore
    const database = yield* Database
    const pageSize = yield* PageSize

    const tx = <A>(effect: Effect.Effect<A, IssueError, Db>) => database.transaction(effect)

    const resolveReadableIssue = Effect.fnUntraced(function* (
      rawIssueId: IssueId,
      extraSpan?: Record<string, unknown>,
    ) {
      const projectId = yield* requireProject("event:read")
      const issueId = yield* store.resolveId(projectId, rawIssueId)
      yield* Effect.annotateCurrentSpan(
        extraSpan === undefined ? { issueId } : { issueId, ...extraSpan },
      )
      return { projectId, issueId }
    })

    const mutateIssue = Effect.fnUntraced(function* <A>(
      rawIssueId: IssueId,
      extraSpan: Record<string, unknown>,
      action: (
        projectId: ProjectId,
        issueId: IssueId,
        actorId: string,
      ) => Effect.Effect<A, IssueError, Db>,
    ) {
      const projectId = yield* requireProject("event:write")
      const actorId = yield* CurrentActor
      return yield* tx(
        Effect.gen(function* () {
          const issueId = yield* store.resolveId(projectId, rawIssueId)
          yield* Effect.annotateCurrentSpan({ issueId, ...extraSpan })
          return yield* action(projectId, issueId, actorId)
        }),
      )
    })

    const batchIssues = Effect.fnUntraced(function* (
      issueIds: readonly IssueId[],
      spanAttrs: Record<string, unknown>,
      action: (
        projectId: ProjectId,
        issueId: IssueId,
        actorId: string,
      ) => Effect.Effect<unknown, IssueError, Db>,
    ) {
      const projectId = yield* requireProject("event:write")
      const actorId = yield* CurrentActor
      const ids = [...new Set(issueIds)]
      yield* Effect.annotateCurrentSpan({ issueIds: ids.length, ...spanAttrs })
      yield* tx(
        Effect.forEach(ids, (issueId) => action(projectId, issueId, actorId), {
          concurrency: 1,
          discard: true,
        }),
      )
      return { updated: ids.length }
    })

    return handlers.handleAll({
      listIssues: Effect.fn("issues.list")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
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
          environments: Option.some([
            ...(query.environments ?? []),
            ...Option.toArray(environment),
          ]),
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
        const projectId = yield* requireProject("event:write")
        const actorId = yield* CurrentActor
        const ids = [...new Set(payload.issueIds)]
        yield* Effect.annotateCurrentSpan({ issueIds: ids.length })
        // fallow-ignore-next-line security-sink -- Issue 合并按 UUID 列表迁移记录，不做对象递归合并
        return yield* tx(store.merge(projectId, ids, actorId))
      }),
      listMergedIssues: Effect.fn("issues.listMerged")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        const issueId = yield* store.resolveId(projectId, params.issueId)
        yield* Effect.annotateCurrentSpan({ issueId })
        return { merged: yield* store.listMerged(projectId, issueId) }
      }),
      unmergeIssue: Effect.fn("issues.unmerge")(function* ({ params, payload }) {
        const projectId = yield* requireProject("event:write")
        const actorId = yield* CurrentActor
        yield* Effect.annotateCurrentSpan({
          issueId: params.issueId,
          mergedIssueId: payload.mergedIssueId,
        })
        return yield* tx(
          Effect.gen(function* () {
            const issueId = yield* store.resolveId(projectId, params.issueId)
            return yield* store.unmerge(projectId, issueId, payload.mergedIssueId, actorId)
          }),
        )
      }),
      getIssueTagValues: Effect.fn("issues.tagValues")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const result = yield* store.tagValues(
          projectId,
          query.key,
          opt(query.search),
          query.limit ?? 20,
        )
        return { values: result.values }
      }),
      getIssueTagKeys: Effect.fn("issues.tagKeys")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const result = yield* store.tagKeys(projectId, opt(query.search), query.limit ?? 20)
        return { keys: result.keys }
      }),
      listIssueTags: Effect.fn("issues.tags")(function* ({ params, query }) {
        const projectId = yield* requireProject("event:read")
        const issueId = yield* store.resolveId(projectId, params.issueId)
        yield* Effect.annotateCurrentSpan({
          issueId,
          key: query.key,
          sort: query.sort,
        })
        return yield* store.tags(projectId, issueId, {
          environment: opt(query.environment),
          start: opt(query.start),
          end: opt(query.end),
          key: opt(query.key),
          search: opt(query.search),
          sort: query.sort ?? "-count",
          limit: query.limit ?? 50,
          offset: query.offset ?? 0,
        })
      }),
      listSavedViews: Effect.fn("issues.listViews")(function* () {
        const projectId = yield* requireProject("event:read")
        return { views: yield* store.listViews(projectId, yield* CurrentActor) }
      }),
      createSavedView: Effect.fn("issues.createView")(function* ({ payload }) {
        const projectId = yield* requireProject("event:write")
        return yield* store.createView(projectId, yield* CurrentActor, payload)
      }),
      updateSavedView: Effect.fn("issues.updateView")(function* ({ params, payload }) {
        const projectId = yield* requireProject("event:write")
        yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
        return yield* store.updateView(projectId, yield* CurrentActor, params.viewId, payload)
      }),
      deleteSavedView: Effect.fn("issues.deleteView")(function* ({ params }) {
        const projectId = yield* requireProject("event:write")
        yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
        return {
          deleted: (yield* store.deleteView(projectId, yield* CurrentActor, params.viewId)).deleted,
        }
      }),
      setIssuePriority: Effect.fn("issues.setPriority")(function* ({ params, payload }) {
        return yield* mutateIssue(
          params.issueId,
          { priority: payload.priority },
          (projectId, issueId, actorId) =>
            store.setPriority(projectId, issueId, payload.priority, actorId),
        )
      }),
      setIssueAssignee: Effect.fn("issues.setAssignee")(function* ({ params, payload }) {
        const projectId = yield* requireProject("event:write")
        if (payload.assigneeId !== null) {
          const project = yield* projects.get(projectId)
          const role = yield* memberships.role(project.organizationId, payload.assigneeId)
          if (Option.isNone(role)) {
            return yield* new InvalidError({ detail: "指派用户不属于该项目所属组织" })
          }
        }
        return yield* mutateIssue(params.issueId, {}, (resolvedProjectId, issueId, actorId) =>
          store.setAssignee(
            resolvedProjectId,
            issueId,
            Option.fromNullOr(payload.assigneeId),
            actorId,
          ),
        )
      }),
      setIssuesStatus: Effect.fn("issues.setStatuses")(function* ({ payload }) {
        const ignore = ignoreInput(payload)
        return yield* batchIssues(
          payload.issueIds,
          { status: payload.status },
          (projectId, issueId, actorId) =>
            store.setStatus(projectId, issueId, payload.status, actorId, Option.none(), ignore),
        )
      }),
      setIssuesPriority: Effect.fn("issues.setPriorities")(function* ({ payload }) {
        return yield* batchIssues(
          payload.issueIds,
          { priority: payload.priority },
          (projectId, issueId, actorId) =>
            store.setPriority(projectId, issueId, payload.priority, actorId),
        )
      }),
      selectIssueEvent: Effect.fn("issues.selectEvent")(function* ({ params, query }) {
        const projectId = yield* requireProject("event:read")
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
      getIssue: Effect.fn("issues.get")(function* ({ params, query }) {
        const { projectId, issueId } = yield* resolveReadableIssue(params.issueId)
        return yield* store.get(projectId, issueId, {
          ...eventFilters(query),
          trend: opt(query.trend),
        })
      }),
      setIssueStatus: Effect.fn("issues.setStatus")(function* ({ params, payload }) {
        const resolution =
          payload.resolvedInNextRelease === true
            ? Option.some({
                type: "in_next_release" as const,
                anchorAt: yield* nowEpochSeconds,
              })
            : Option.none()
        const ignore = ignoreInput(payload)
        return yield* mutateIssue(
          params.issueId,
          { status: payload.status },
          (projectId, issueId, actorId) =>
            store.setStatus(projectId, issueId, payload.status, actorId, resolution, ignore),
        )
      }),
      deleteIssue: Effect.fn("issues.delete")(function* ({ params }) {
        return {
          deleted: yield* mutateIssue(params.issueId, {}, (projectId, issueId, actorId) =>
            store.delete(projectId, issueId, actorId),
          ),
        }
      }),
    })
  }),
)
