import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import {
  OrganizationIdSchema,
  type OrganizationId,
  ProjectIdSchema,
  type ProjectId,
  type ProjectProfile,
  ProjectProfileSchema,
  SlugSchema,
  type TeamId,
  TeamIdSchema,
} from "./model.ts"
import { Context, type Effect, type Option, Schema } from "effect"
import type { Db } from "@watchpost/postgres"

export const ProjectConfigSchema = Schema.Struct({
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  projectRoot: Schema.OptionFromNullOr(Schema.String),
  eventQuotaPerHour: Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0))),
})

export type ProjectConfig = typeof ProjectConfigSchema.Type

export const ProjectSlugSchema = SlugSchema

export type ProjectSlug = typeof ProjectSlugSchema.Type

export const ProjectDescriptorSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  organizationId: OrganizationIdSchema,
  teamIds: Schema.Array(TeamIdSchema),
})

export type ProjectDescriptor = typeof ProjectDescriptorSchema.Type

export const ProjectSummarySchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
})

export type ProjectSummary = typeof ProjectSummarySchema.Type

export const profileOf = (summary: ProjectSummary): ProjectProfile => {
  const { teamIds: _teamIds, ...profile } = summary
  return profile
}

export const CreateProjectInputSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: Schema.OptionFromNullOr(Schema.String),
  teamIds: Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, 50)),
})

export type CreateProjectInput = typeof CreateProjectInputSchema.Type

export type UpdateProjectInput = {
  readonly slug: Option.Option<ProjectSlug>
  readonly platform: Option.Option<string>
  readonly teamIds: Option.Option<readonly TeamId[]>
}

export class ProjectError extends Schema.TaggedError<
  ProjectError,
  { readonly brand: unique symbol }
>()("ProjectError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Denied", "Invalid", "NotFound", "Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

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
