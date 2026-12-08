import { FAILURE_FIELDS, type FailureCode } from "@watchpost/model"
import {
  OrganizationIdSchema,
  type OrganizationId,
  ProjectIdSchema,
  type ProjectId,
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
  ...ProjectDescriptorSchema.fields,
  slug: SlugSchema,
  platform: Schema.OptionFromNullOr(Schema.String),
})

export type ProjectSummary = typeof ProjectSummarySchema.Type

const PROJECT_FAILURE_CODES = [
  "Denied",
  "NotFound",
  "Unavailable",
  "Corrupt",
] as const satisfies readonly FailureCode[]

const ProjectFailureCodeSchema = Schema.Literals(PROJECT_FAILURE_CODES)

export class ProjectError extends Schema.TaggedError<
  ProjectError,
  { readonly brand: unique symbol }
>()("ProjectError", {
  ...FAILURE_FIELDS,
  code: ProjectFailureCodeSchema,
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
