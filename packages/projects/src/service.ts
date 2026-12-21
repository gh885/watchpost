import type {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type {
  CreateProjectInput,
  OrganizationId,
  ProjectConfig,
  ProjectDescriptor,
  ProjectId,
  ProjectKey,
  ProjectSummary,
  Slug,
  TeamId,
} from "./index.ts"

export type UpdateProjectInput = {
  readonly slug: Option.Option<Slug>
  readonly platform: Option.Option<string>
  readonly teamIds: Option.Option<readonly TeamId[]>
}

export type UpdateProjectConfigInput = {
  readonly projectRoot: Option.Option<Option.Option<string>>
  readonly eventQuotaPerHour: Option.Option<Option.Option<number>>
  readonly transactionQuotaPerHour: Option.Option<Option.Option<number>>
}

export type ProjectKeyError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type ProjectError = ProjectKeyError | DeniedError

export class ProjectStore extends Context.Service<
  ProjectStore,
  {
    readonly authorize: (
      projectId: ProjectId,
      key: string,
    ) => Effect.Effect<ProjectConfig, ProjectError>
    readonly config: (
      projectId: ProjectId,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError, Db>
    readonly updateConfig: (
      projectId: ProjectId,
      input: UpdateProjectConfigInput,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError>
    readonly get: (projectId: ProjectId) => Effect.Effect<ProjectDescriptor, ProjectError>
    readonly list: (
      organizationId: OrganizationId,
    ) => Effect.Effect<readonly ProjectSummary[], ProjectError>
    readonly create: (input: CreateProjectInput) => Effect.Effect<ProjectSummary, ProjectError>
    readonly update: (
      projectId: ProjectId,
      input: UpdateProjectInput,
    ) => Effect.Effect<Option.Option<ProjectSummary>, ProjectError>
    readonly remove: (projectId: ProjectId) => Effect.Effect<boolean, ProjectError>
  }
>()("watchpost/projects/ProjectStore") {}

export type CreateKeyInput = {
  readonly projectId: ProjectId
  readonly name: Option.Option<string>
}

export type UpdateKeyInput = {
  readonly name: Option.Option<string>
  readonly enabled: Option.Option<boolean>
}

export class ProjectKeyStore extends Context.Service<
  ProjectKeyStore,
  {
    readonly list: (projectId: ProjectId) => Effect.Effect<readonly ProjectKey[], ProjectKeyError>
    readonly create: (input: CreateKeyInput) => Effect.Effect<ProjectKey, ProjectKeyError>
    readonly update: (
      projectId: ProjectId,
      publicKey: string,
      input: UpdateKeyInput,
    ) => Effect.Effect<Option.Option<ProjectKey>, ProjectKeyError>
    readonly remove: (
      projectId: ProjectId,
      publicKey: string,
    ) => Effect.Effect<boolean, ProjectKeyError>
  }
>()("watchpost/projects/ProjectKeyStore") {}
