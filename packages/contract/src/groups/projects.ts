import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { ProjectKeySchema } from "@watchpost/projects/key"
import {
  OrganizationIdSchema,
  ProjectProfileSchema,
  SlugSchema,
  TeamIdSchema,
} from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { ProjectKeyParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const errors = [
  UnauthenticatedError,
  DeniedError,
  InvalidError,
  CorruptError,
  NotFoundError,
  UnavailableError,
]

const ProjectListItemSchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
  canWrite: Schema.Boolean,
  canAdmin: Schema.Boolean,
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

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

const createKeyPayload = Schema.Struct({ name: Schema.optionalKey(Schema.String) })

const updateKeyPayload = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
})

const listProjectsEndpoint = HttpApiEndpoint.get("listProjects", "/api/projects", {
  query: listQuery,
  success: Schema.Struct({ projects: Schema.Array(ProjectListItemSchema) }),
  error: errors,
})

const createProjectEndpoint = HttpApiEndpoint.post("createProject", "/api/projects", {
  payload: createPayload,
  success: ProjectListItemSchema,
  error: errors,
})

const updateProjectEndpoint = HttpApiEndpoint.patch("updateProject", "/api/:projectId", {
  params: ProjectParamsSchema,
  payload: updatePayload,
  success: ProjectListItemSchema,
  error: errors,
}).middleware(Authorization)

const deleteProjectEndpoint = HttpApiEndpoint.delete("deleteProject", "/api/:projectId", {
  params: ProjectParamsSchema,
  success: Schema.Struct({ deleted: Schema.Boolean }),
  error: errors,
}).middleware(Authorization)

const listProjectKeysEndpoint = HttpApiEndpoint.get("listProjectKeys", "/api/:projectId/keys", {
  params: ProjectParamsSchema,
  success: Schema.Struct({ keys: Schema.Array(ProjectKeySchema) }),
  error: errors,
}).middleware(Authorization)

const createProjectKeyEndpoint = HttpApiEndpoint.post("createProjectKey", "/api/:projectId/keys", {
  params: ProjectParamsSchema,
  payload: createKeyPayload,
  success: ProjectKeySchema,
  error: errors,
}).middleware(Authorization)

const updateProjectKeyEndpoint = HttpApiEndpoint.patch(
  "updateProjectKey",
  "/api/:projectId/keys/:publicKey",
  {
    params: ProjectKeyParamsSchema,
    payload: updateKeyPayload,
    success: ProjectKeySchema,
    error: errors,
  },
).middleware(Authorization)

const deleteProjectKeyEndpoint = HttpApiEndpoint.delete(
  "deleteProjectKey",
  "/api/:projectId/keys/:publicKey",
  {
    params: ProjectKeyParamsSchema,
    success: Schema.Struct({ deleted: Schema.Boolean }),
    error: errors,
  },
).middleware(Authorization)

export const projectsGroup = HttpApiGroup.make("projects").add(
  listProjectsEndpoint,
  createProjectEndpoint,
  updateProjectEndpoint,
  deleteProjectEndpoint,
  listProjectKeysEndpoint,
  createProjectKeyEndpoint,
  updateProjectKeyEndpoint,
  deleteProjectKeyEndpoint,
)

type ParamsOf<Endpoint> = HttpApiEndpoint.Params<Endpoint>["Type"]
type QueryOf<Endpoint> = HttpApiEndpoint.Query<Endpoint>["Type"]
type PayloadOf<Endpoint> = HttpApiEndpoint.Payload<Endpoint>["Type"]

export type ListProjectsArgs = { readonly query: QueryOf<typeof listProjectsEndpoint> }

export type CreateProjectArgs = { readonly payload: PayloadOf<typeof createProjectEndpoint> }

export type UpdateProjectArgs = {
  readonly params: ParamsOf<typeof updateProjectEndpoint>
  readonly payload: PayloadOf<typeof updateProjectEndpoint>
}

export type DeleteProjectArgs = { readonly params: ParamsOf<typeof deleteProjectEndpoint> }

export type ListProjectKeysArgs = { readonly params: ParamsOf<typeof listProjectKeysEndpoint> }

export type CreateProjectKeyArgs = {
  readonly params: ParamsOf<typeof createProjectKeyEndpoint>
  readonly payload: PayloadOf<typeof createProjectKeyEndpoint>
}

export type UpdateProjectKeyArgs = {
  readonly params: ParamsOf<typeof updateProjectKeyEndpoint>
  readonly payload: PayloadOf<typeof updateProjectKeyEndpoint>
}

export type DeleteProjectKeyArgs = { readonly params: ParamsOf<typeof deleteProjectKeyEndpoint> }
