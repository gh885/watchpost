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
  ProjectSlug,
  ProjectSummary,
  TeamId,
} from "./model.ts"

export type UpdateProjectInput = {
  readonly slug: Option.Option<ProjectSlug>
  readonly platform: Option.Option<string>
  readonly teamIds: Option.Option<readonly TeamId[]>
}

export type ProjectError =
  | CorruptError
  | DeniedError
  | InvalidError
  | NotFoundError
  | UnavailableError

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
