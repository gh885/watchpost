import {
  FAILURE_FIELDS,
  type FailureCode,
  ProjectIdSchema,
  type ProjectId,
} from "@watchpost/interfaces"
import { Context, type Effect, Schema } from "effect"

export const ProjectConfigSchema = Schema.Struct({
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  projectRoot: Schema.optional(Schema.String),
})

export type ProjectConfig = typeof ProjectConfigSchema.Type

export const ProjectAccessSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  tokenId: Schema.String,
})

export type ProjectAccess = typeof ProjectAccessSchema.Type

const PROJECT_FAILURE_CODES = [
  "Denied",
  "Unavailable",
  "Corrupt",
] as const satisfies ReadonlyArray<FailureCode>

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
    readonly authorizeToken: (token: string) => Effect.Effect<ProjectAccess, ProjectError>
  }
>()("watchpost/projects/ProjectStore") {}
