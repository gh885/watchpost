import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import {
  OrganizationIdSchema,
  type OrganizationId,
  ProjectIdSchema,
  type ProjectId,
  type ProjectProfile,
  ProjectProfileSchema,
  SlugSchema,
  TeamIdSchema,
} from "./model.ts"
import { Context, type Effect, Schema } from "effect"

export const ProjectConfigSchema = Schema.Struct({
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  projectRoot: Schema.OptionFromNullOr(Schema.String),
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

export class ProjectError extends Schema.TaggedError<
  ProjectError,
  { readonly brand: unique symbol }
>()("ProjectError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Denied", "NotFound", "Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

export class ProjectStore extends Context.Service<
  ProjectStore,
  {
    readonly authorize: (
      projectId: ProjectId,
      key: string,
    ) => Effect.Effect<ProjectConfig, ProjectError>
    readonly get: (projectId: ProjectId) => Effect.Effect<ProjectDescriptor, ProjectError>
    readonly list: (
      organizationId: OrganizationId,
    ) => Effect.Effect<readonly ProjectSummary[], ProjectError>
  }
>()("watchpost/projects/ProjectStore") {}
