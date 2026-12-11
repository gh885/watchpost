import {
  OrganizationIdSchema,
  ProjectIdSchema,
  ProjectProfileSchema,
  SlugSchema,
  TeamIdSchema,
} from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import {
  CorruptData,
  Forbidden,
  InvalidRequest,
  NotFound,
  ServiceUnavailable,
  Unauthenticated,
} from "./problem.ts"

const errors = [
  Unauthenticated,
  Forbidden,
  InvalidRequest,
  CorruptData,
  NotFound,
  ServiceUnavailable,
]

const ProjectListItemSchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  canWrite: Schema.Boolean,
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const projectParams = Schema.Struct({ projectId: ProjectIdSchema })

const teamIds = Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, 50))

const listQuery = Schema.Struct({ organizationId: OrganizationIdSchema })

const createPayload = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  teamIds,
})

const updatePayload = Schema.Struct({
  slug: Schema.optionalKey(SlugSchema),
  teamIds: Schema.optionalKey(teamIds),
})

export type ListProjectsArgs = { readonly query: typeof listQuery.Type }

export type CreateProjectArgs = { readonly payload: typeof createPayload.Type }

export type UpdateProjectArgs = {
  readonly params: typeof projectParams.Type
  readonly payload: typeof updatePayload.Type
}

export type DeleteProjectArgs = { readonly params: typeof projectParams.Type }

export const projectsGroup = HttpApiGroup.make("projects")
  .add(
    HttpApiEndpoint.get("listProjects", "/api/projects", {
      query: listQuery,
      success: Schema.Struct({ projects: Schema.Array(ProjectListItemSchema) }),
      error: errors,
    }),
  )
  .add(
    HttpApiEndpoint.post("createProject", "/api/projects", {
      payload: createPayload,
      success: ProjectListItemSchema,
      error: errors,
    }),
  )
  .add(
    HttpApiEndpoint.patch("updateProject", "/api/:projectId", {
      params: projectParams,
      payload: updatePayload,
      success: ProjectListItemSchema,
      error: errors,
    }).middleware(Authorization),
  )
  .add(
    HttpApiEndpoint.delete("deleteProject", "/api/:projectId", {
      params: projectParams,
      success: Schema.Struct({ deleted: Schema.Boolean }),
      error: errors,
    }).middleware(Authorization),
  )
