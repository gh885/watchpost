import {
  CurrentProject,
  type IssueRelease,
  type IssueReleasesArgs,
  type ListReleasesArgs,
  type ReleaseArgs,
  type ReleaseSummary,
} from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import {
  type IssueRelease as StoredIssueRelease,
  type ReleaseSummary as StoredRelease,
} from "@watchpost/releases"
import { ReleaseStore } from "@watchpost/releases/service"
import { Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"

const summary = (release: StoredRelease): ReleaseSummary => ({
  version: release.version,
  created_at: release.created_at,
  released_at: release.released_at,
  first_seen: release.first_seen,
  last_seen: release.last_seen,
  new_groups: release.new_groups,
})

const issueRelease = (release: StoredIssueRelease): IssueRelease => ({
  version: release.version,
  environment: release.environment,
  first_seen: release.first_seen,
  last_seen: release.last_seen,
})

export const listReleases = Effect.fn("releases.list")(function* ({ query }: ListReleasesArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const listed = yield* store.list({
    projectId,
    query: Option.fromUndefinedOr(query.query),
    cursor: Option.fromUndefinedOr(query.cursor),
    limit: query.limit ?? 25,
  })
  return { releases: listed.releases.map(summary), nextCursor: listed.nextCursor }
})

export const getRelease = Effect.fn("releases.get")(function* ({ params }: ReleaseArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const release = yield* store.detail(projectId, params.version)
  if (Option.isNone(release)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return summary(release.value)
})

export const listIssueReleases = Effect.fn("releases.listForIssue")(function* ({
  params,
}: IssueReleasesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const releases = yield* store.issueReleases(projectId, params.issueId)
  return { releases: releases.map(issueRelease) }
})
