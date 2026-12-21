import { api, type ProjectId } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/service"
import type { ReleaseId } from "@watchpost/releases"
import { ReleaseStore } from "@watchpost/releases/service"
import { Effect, Option, Record } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireFound, requireProject } from "../auth/scopes.ts"
import { pagedQuery } from "../http/pagination.ts"

export const RELEASE_NOT_FOUND = "Release 不存在"

export const releasesHandlers = HttpApiBuilder.group(api, "releases", (handlers) =>
  Effect.gen(function* () {
    const store = yield* ReleaseStore
    const issues = yield* IssueStore

    const releaseSubResource = <const K extends string, A, E, R>(
      span: string,
      key: K,
      load: (releaseId: ReleaseId, projectId: ProjectId) => Effect.Effect<readonly A[], E, R>,
    ) =>
      Effect.fn(span)(function* ({ params }: { readonly params: { readonly version: string } }) {
        const projectId = yield* requireProject("project:read")
        const releaseId = yield* requireFound(
          store.find(projectId, params.version),
          RELEASE_NOT_FOUND,
        )
        return Record.singleton(key, [...(yield* load(releaseId, projectId))])
      })

    return handlers.handleAll({
      listReleases: Effect.fn("releases.list")(function* ({ query }) {
        const projectId = yield* requireProject("project:read")
        const listed = yield* store.list({ projectId, ...pagedQuery(query, 25) })
        return { releases: listed.releases, nextCursor: listed.nextCursor }
      }),
      getRelease: Effect.fn("releases.get")(function* ({ params }) {
        const projectId = yield* requireProject("project:read")
        return yield* requireFound(store.detail(projectId, params.version), RELEASE_NOT_FOUND)
      }),
      updateRelease: Effect.fn("releases.update")(function* ({ params, payload }) {
        const projectId = yield* requireProject("project:write")
        return yield* requireFound(
          store.setStatus(projectId, params.version, payload.status),
          RELEASE_NOT_FOUND,
        )
      }),
      listReleaseCommits: releaseSubResource("releases.commits", "commits", (id) =>
        store.commitsForRelease(id),
      ),
      listReleaseFiles: releaseSubResource("releases.files", "files", (id) =>
        store.fileChangesForRelease(id),
      ),
      listReleaseDeploys: releaseSubResource("releases.deploys", "deploys", (id, projectId) =>
        store.deploysForRelease(id, Option.some(projectId)),
      ),
      listIssueReleases: Effect.fn("releases.listForIssue")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        const issueId = yield* issues.resolveId(projectId, params.issueId)
        return { releases: [...(yield* store.issueReleases(projectId, issueId))] }
      }),
    })
  }),
)
