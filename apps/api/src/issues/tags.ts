import type { IssueId, IssueTagSort } from "@watchpost/contract"
import type { IssueStore } from "@watchpost/issues/service"
import { Effect, Option } from "effect"

import { requireProject } from "../auth/scopes.ts"

const opt = Option.fromUndefinedOr

export const makeIssueTagHandlers = (store: IssueStore["Service"]) => ({
  getIssueTagValues: Effect.fn("issues.tagValues")(function* ({
    query,
  }: {
    readonly query: {
      readonly key: string
      readonly search?: string
      readonly limit?: number
    }
  }) {
    const projectId = yield* requireProject("event:read")
    const result = yield* store.tagValues(
      projectId,
      query.key,
      opt(query.search),
      query.limit ?? 20,
    )
    return { values: result.values }
  }),
  getIssueTagKeys: Effect.fn("issues.tagKeys")(function* ({
    query,
  }: {
    readonly query: {
      readonly search?: string
      readonly limit?: number
    }
  }) {
    const projectId = yield* requireProject("event:read")
    const result = yield* store.tagKeys(projectId, opt(query.search), query.limit ?? 20)
    return { keys: result.keys }
  }),
  listIssueTags: Effect.fn("issues.tags")(function* ({
    params,
    query,
  }: {
    readonly params: { readonly issueId: IssueId }
    readonly query: {
      readonly environment?: string
      readonly start?: number
      readonly end?: number
      readonly key?: string
      readonly search?: string
      readonly sort?: IssueTagSort
      readonly limit?: number
      readonly offset?: number
    }
  }) {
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
})
