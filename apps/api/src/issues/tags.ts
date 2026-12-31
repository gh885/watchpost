import { CurrentProject, api } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

const opt = Option.fromUndefinedOr

export const getIssueTagValues = HttpApiBuilder.handler(
  api,
  "issues",
  "getIssueTagValues",
  Effect.fn("issues.tagValues")(function* ({ query }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    const result = yield* store.tagValues(
      projectId,
      query.key,
      opt(query.search),
      query.limit ?? 20,
    )
    return { values: result.values }
  }),
)

export const getIssueTagKeys = HttpApiBuilder.handler(
  api,
  "issues",
  "getIssueTagKeys",
  Effect.fn("issues.tagKeys")(function* ({ query }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    const result = yield* store.tagKeys(projectId, opt(query.search), query.limit ?? 20)
    return { keys: result.keys }
  }),
)

export const listIssueTags = HttpApiBuilder.handler(
  api,
  "issues",
  "listIssueTags",
  Effect.fn("issues.tags")(function* ({ params, query }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    const issueId = yield* store.resolveId(projectId, params.issueId)
    yield* Effect.annotateCurrentSpan({ issueId, key: query.key, sort: query.sort })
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
)
