import type {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type {
  CreateProjectInput,
  InboundFiltersPatch,
  OrganizationId,
  ProjectConfig,
  ProjectDescriptor,
  ProjectId,
  ProjectSummary,
  Slug,
  TeamId,
} from "./model.ts"

export type UpdateProjectInput = {
  readonly slug: Option.Option<Slug>
  readonly platform: Option.Option<string>
  readonly teamIds: Option.Option<readonly TeamId[]>
}

export type UpdateProjectConfigInput = {
  readonly projectRoot: Option.Option<Option.Option<string>>
  readonly eventQuotaPerHour: Option.Option<Option.Option<number>>
  readonly transactionQuotaPerHour: Option.Option<Option.Option<number>>
  readonly allowedDomains: Option.Option<readonly string[]>
  readonly filters: Option.Option<InboundFiltersPatch>
}

export type ProjectKeyError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type ProjectError = ProjectKeyError | DeniedError

/** @effect-expect-leaking Db */
export class ProjectStore extends Context.Service<
  ProjectStore,
  {
    readonly authorize: (
      projectId: ProjectId,
      key: string,
    ) => Effect.Effect<ProjectConfig, ProjectError, Db>
    readonly config: (
      projectId: ProjectId,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError, Db>
    readonly updateConfig: (
      projectId: ProjectId,
      input: UpdateProjectConfigInput,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError, Db>
    readonly get: (projectId: ProjectId) => Effect.Effect<ProjectDescriptor, ProjectError, Db>
    readonly list: (
      organizationId: OrganizationId,
    ) => Effect.Effect<readonly ProjectSummary[], ProjectError, Db>
    readonly create: (
      input: CreateProjectInput,
    ) => Effect.Effect<ProjectSummary, ProjectError, TxDb>
    readonly update: (
      projectId: ProjectId,
      input: UpdateProjectInput,
    ) => Effect.Effect<Option.Option<ProjectSummary>, ProjectError, TxDb>
    readonly remove: (projectId: ProjectId) => Effect.Effect<boolean, ProjectError, Db>
  }
>()("watchpost/projects/ProjectStore") {}
