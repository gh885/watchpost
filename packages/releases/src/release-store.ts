import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues/model"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects/model"
import { Context, type Effect, type Option } from "effect"

import type {
  IssueRelease,
  ListedReleases,
  ListReleasesRequest,
  ReleaseId,
  ReleaseSummary,
} from "./model.ts"

export type ReleaseError = CorruptError | UnavailableError

export type EnsureReleaseInput = {
  readonly projectId: ProjectId
  readonly version: string
  readonly environment: Option.Option<string>
  readonly timestamp: number
}

export type NewIssueInput = {
  readonly projectId: ProjectId
  readonly releaseId: ReleaseId
  readonly environment: Option.Option<string>
  readonly timestamp: number
}

export type EnsuredRelease = {
  readonly id: ReleaseId
  readonly createdAt: number
}

/** @effect-expect-leaking Db */
export class ReleaseStore extends Context.Service<
  ReleaseStore,
  {
    readonly ensure: (
      input: EnsureReleaseInput,
    ) => Effect.Effect<Option.Option<EnsuredRelease>, ReleaseError, Db>
    readonly markNewIssue: (input: NewIssueInput) => Effect.Effect<void, ReleaseError, Db>
    readonly list: (request: ListReleasesRequest) => Effect.Effect<ListedReleases, ReleaseError, Db>
    readonly find: (
      projectId: ProjectId,
      version: string,
    ) => Effect.Effect<Option.Option<ReleaseId>, ReleaseError, Db>
    readonly detail: (
      projectId: ProjectId,
      version: string,
    ) => Effect.Effect<Option.Option<ReleaseSummary>, ReleaseError, Db>
    readonly issueReleases: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<readonly IssueRelease[], ReleaseError, Db>
    readonly prune: (
      before: Date,
      limit: number,
    ) => Effect.Effect<readonly ReleaseId[], ReleaseError, Db>
  }
>()("watchpost/releases/ReleaseStore") {}
