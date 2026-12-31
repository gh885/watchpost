import { api, type ProjectId } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/service"
import type { ReleaseId } from "@watchpost/releases"
import { ReleaseStore } from "@watchpost/releases/service"
import { Effect, Option, Record } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireFound } from "../auth/scopes.ts"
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
      Effect.fn(span)(function* ({
        params,
      }: {
        readonly params: { readonly projectId: ProjectId; readonly version: string }
      }) {
        const { projectId, version } = params
        const releaseId = yield* requireFound(store.find(projectId, version), RELEASE_NOT_FOUND)
        return Record.singleton(key, [...(yield* load(releaseId, projectId))])
      })

    return handlers.handleAll({
      listReleases: Effect.fn("releases.list")(function* ({ params: { projectId }, query }) {
        const listed = yield* store.list({ projectId, ...pagedQuery(query, 25) })
        return { releases: listed.releases, nextCursor: listed.nextCursor }
      }),
      getRelease: Effect.fn("releases.get")(function* ({ params: { projectId, version } }) {
        return yield* requireFound(store.detail(projectId, version), RELEASE_NOT_FOUND)
      }),
      updateRelease: Effect.fn("releases.update")(function* ({
        params: { projectId, version },
        payload,
      }) {
        return yield* requireFound(
          store.setStatus(projectId, version, payload.status),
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
      listIssueReleases: Effect.fn("releases.listForIssue")(function* ({
        params: { projectId, issueId: rawIssueId },
      }) {
        const issueId = yield* issues.resolveId(projectId, rawIssueId)
        return { releases: [...(yield* store.issueReleases(projectId, issueId))] }
      }),
    })
  }),
)
