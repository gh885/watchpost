import { ProjectKeySchema, PublicKeySchema } from "@watchpost/projects/key"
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
  teamIds: Schema.Array(TeamIdSchema),
  canWrite: Schema.Boolean,
  canAdmin: Schema.Boolean,
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const projectParams = Schema.Struct({ projectId: ProjectIdSchema })

const teamIds = Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, 50))

const listQuery = Schema.Struct({ organizationId: OrganizationIdSchema })

const createPayload = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: Schema.optionalKey(Schema.String),
  teamIds,
})

const updatePayload = Schema.Struct({
  slug: Schema.optionalKey(SlugSchema),
  platform: Schema.optionalKey(Schema.String),
  teamIds: Schema.optionalKey(teamIds),
})

const keyParams = Schema.Struct({ projectId: ProjectIdSchema, publicKey: PublicKeySchema })

const createKeyPayload = Schema.Struct({ name: Schema.optionalKey(Schema.String) })

const updateKeyPayload = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
})

export type ListProjectsArgs = { readonly query: typeof listQuery.Type }

export type CreateProjectArgs = { readonly payload: typeof createPayload.Type }

export type UpdateProjectArgs = {
  readonly params: typeof projectParams.Type
  readonly payload: typeof updatePayload.Type
}

export type DeleteProjectArgs = { readonly params: typeof projectParams.Type }

export type ListProjectKeysArgs = { readonly params: typeof projectParams.Type }

export type CreateProjectKeyArgs = {
  readonly params: typeof projectParams.Type
  readonly payload: typeof createKeyPayload.Type
}

export type UpdateProjectKeyArgs = {
  readonly params: typeof keyParams.Type
  readonly payload: typeof updateKeyPayload.Type
}

export type DeleteProjectKeyArgs = { readonly params: typeof keyParams.Type }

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
  .add(
    HttpApiEndpoint.get("listProjectKeys", "/api/:projectId/keys", {
      params: projectParams,
      success: Schema.Struct({ keys: Schema.Array(ProjectKeySchema) }),
      error: errors,
    }).middleware(Authorization),
  )
  .add(
    HttpApiEndpoint.post("createProjectKey", "/api/:projectId/keys", {
      params: projectParams,
      payload: createKeyPayload,
      success: ProjectKeySchema,
      error: errors,
    }).middleware(Authorization),
  )
  .add(
    HttpApiEndpoint.patch("updateProjectKey", "/api/:projectId/keys/:publicKey", {
      params: keyParams,
      payload: updateKeyPayload,
      success: ProjectKeySchema,
      error: errors,
    }).middleware(Authorization),
  )
  .add(
    HttpApiEndpoint.delete("deleteProjectKey", "/api/:projectId/keys/:publicKey", {
      params: keyParams,
      success: Schema.Struct({ deleted: Schema.Boolean }),
      error: errors,
    }).middleware(Authorization),
  )
