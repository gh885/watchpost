import {
  CurrentProject,
  type IssueRelease,
  type IssueReleasesArgs,
  type ProjectId,
  type ListReleasesArgs,
  type ReleaseArgs,
  type ReleaseCommit,
  type ReleaseDeploy,
  type ReleaseFileChange,
  type UpdateReleaseArgs,
} from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { ReleaseStore } from "@watchpost/releases/service"
import { Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"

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
  return { releases: listed.releases, nextCursor: listed.nextCursor }
})

export const getRelease = Effect.fn("releases.get")(function* ({ params }: ReleaseArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const release = yield* store.detail(projectId, params.version)
  if (Option.isNone(release)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return release.value
})

export const updateRelease = Effect.fn("releases.update")(function* ({
  params,
  payload,
}: UpdateReleaseArgs) {
  yield* requireScope("project:write")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const updated = yield* store.setStatus(projectId, params.version, payload.status)
  if (Option.isNone(updated)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return updated.value
})

const releaseOf = Effect.fnUntraced(function* (projectId: ProjectId, version: string) {
  const store = yield* ReleaseStore
  const release = yield* store.find(projectId, version)
  if (Option.isNone(release)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return release.value
})

export const listReleaseCommits = Effect.fn("releases.commits")(function* ({
  params,
}: ReleaseArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const releaseId = yield* releaseOf(projectId, params.version)
  const store = yield* ReleaseStore
  const commits = yield* store.commitsForRelease(releaseId)
  return { commits: [...commits] } satisfies { readonly commits: readonly ReleaseCommit[] }
})

export const listReleaseFiles = Effect.fn("releases.files")(function* ({ params }: ReleaseArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const releaseId = yield* releaseOf(projectId, params.version)
  const store = yield* ReleaseStore
  const files = yield* store.fileChangesForRelease(releaseId)
  return { files: [...files] } satisfies { readonly files: readonly ReleaseFileChange[] }
})

export const listReleaseDeploys = Effect.fn("releases.deploys")(function* ({
  params,
}: ReleaseArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const releaseId = yield* releaseOf(projectId, params.version)
  const store = yield* ReleaseStore
  const deploys = yield* store.deploysForRelease(releaseId, Option.some(projectId))
  return { deploys: [...deploys] } satisfies { readonly deploys: readonly ReleaseDeploy[] }
})

export const listIssueReleases = Effect.fn("releases.listForIssue")(function* ({
  params,
}: IssueReleasesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* ReleaseStore
  const releases = yield* store.issueReleases(projectId, params.issueId)
  return { releases: [...releases] } satisfies { readonly releases: readonly IssueRelease[] }
})
