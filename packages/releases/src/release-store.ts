import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import type { Db, TxDb } from "@watchpost/postgres"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { Context, Layer, type Effect, type Option } from "effect"

import { commitOps } from "./commits.ts"
import { deployOps } from "./deploys.ts"
import type {
  IssueRelease,
  ListedReleases,
  ListReleasesRequest,
  ReleaseCommit,
  ReleaseCommitInput,
  ReleaseDeploy,
  ReleaseFileChange,
  ReleaseId,
  ReleaseProjectSummary,
  ReleaseStatus,
  ReleaseSummary,
} from "./model.ts"
import { orgReleaseOps } from "./org-releases.ts"
import { projectReleaseOps } from "./project-releases.ts"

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

export type OrganizationRelease = {
  readonly id: ReleaseId
  readonly version: string
  readonly createdAt: number
  readonly releasedAt: Option.Option<number>
  readonly url: Option.Option<string>
  readonly status: ReleaseStatus
  readonly projects: readonly ReleaseProjectSummary[]
  readonly lastEvent: Option.Option<number>
  readonly commitCount: number
  readonly deployCount: number
  readonly lastCommit: Option.Option<ReleaseCommit>
}

export type CreateReleaseInput = {
  readonly organizationId: OrganizationId
  readonly version: string
  readonly projectIds: readonly ProjectId[]
  readonly url: Option.Option<string>
  readonly releasedAt: Option.Option<number>
  readonly status: Option.Option<ReleaseStatus>
  readonly createdAt: number
}

export type UpdateReleaseInput = Pick<CreateReleaseInput, "url" | "releasedAt" | "status">

export type DeployInput = {
  readonly releaseId: ReleaseId
  readonly organizationId: OrganizationId
  readonly projectIds: readonly ProjectId[]
  readonly environment: string
  readonly name: Option.Option<string>
  readonly url: Option.Option<string>
  readonly dateStarted: Option.Option<number>
  readonly dateFinished: number
}

export type DeleteReleaseResult = "deleted" | "missing" | "unsafe"

/** @effect-expect-leaking Db */
export class ReleaseStore extends Context.Service<
  ReleaseStore,
  {
    readonly ensure: (
      input: EnsureReleaseInput,
    ) => Effect.Effect<Option.Option<EnsuredRelease>, ReleaseError, TxDb>
    readonly markNewIssue: (input: NewIssueInput) => Effect.Effect<void, ReleaseError, TxDb>
    readonly list: (request: ListReleasesRequest) => Effect.Effect<ListedReleases, ReleaseError, Db>
    readonly find: (
      projectId: ProjectId,
      version: string,
    ) => Effect.Effect<Option.Option<ReleaseId>, ReleaseError, Db>
    readonly detail: (
      projectId: ProjectId,
      version: string,
    ) => Effect.Effect<Option.Option<ReleaseSummary>, ReleaseError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      version: string,
      status: ReleaseStatus,
    ) => Effect.Effect<Option.Option<ReleaseSummary>, ReleaseError, Db>
    readonly issueReleases: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<readonly IssueRelease[], ReleaseError, Db>
    readonly prune: (
      before: Date,
      limit: number,
    ) => Effect.Effect<
      { readonly releases: number; readonly issueLinks: number },
      ReleaseError,
      TxDb
    >
    readonly organizationRelease: (
      organizationId: OrganizationId,
      version: string,
    ) => Effect.Effect<Option.Option<OrganizationRelease>, ReleaseError, Db>
    readonly create: (
      input: CreateReleaseInput,
    ) => Effect.Effect<
      { readonly created: boolean; readonly release: OrganizationRelease },
      ReleaseError,
      Db
    >
    readonly update: (
      organizationId: OrganizationId,
      version: string,
      changes: UpdateReleaseInput,
    ) => Effect.Effect<Option.Option<OrganizationRelease>, ReleaseError, Db>
    readonly delete: (
      organizationId: OrganizationId,
      version: string,
    ) => Effect.Effect<DeleteReleaseResult, ReleaseError, TxDb>
    readonly previousWithCommits: (
      organizationId: OrganizationId,
      version: string,
    ) => Effect.Effect<Option.Option<OrganizationRelease>, ReleaseError, Db>
    readonly setCommits: (
      releaseId: ReleaseId,
      commits: readonly ReleaseCommitInput[],
    ) => Effect.Effect<number, ReleaseError, TxDb>
    readonly clearCommits: (releaseId: ReleaseId) => Effect.Effect<void, ReleaseError, Db>
    readonly commitsForRelease: (
      releaseId: ReleaseId,
    ) => Effect.Effect<readonly ReleaseCommit[], ReleaseError, Db>
    readonly fileChangesForRelease: (
      releaseId: ReleaseId,
    ) => Effect.Effect<readonly ReleaseFileChange[], ReleaseError, Db>
    readonly createDeploy: (input: DeployInput) => Effect.Effect<ReleaseDeploy, ReleaseError, Db>
    readonly deploysForRelease: (
      releaseId: ReleaseId,
      projectId: Option.Option<ProjectId>,
    ) => Effect.Effect<readonly ReleaseDeploy[], ReleaseError, Db>
  }
>()("watchpost/releases/ReleaseStore") {
  static readonly layer = Layer.succeed(
    ReleaseStore,
    ReleaseStore.of({
      ...projectReleaseOps,
      ...orgReleaseOps,
      ...commitOps,
      ...deployOps,
    }),
  )
}
