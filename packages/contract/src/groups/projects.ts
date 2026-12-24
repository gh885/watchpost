import {
  FilterPatternListSchema,
  InboundFiltersPatchSchema,
  MAX_PROJECT_TEAMS,
  OrganizationIdSchema,
  ProjectConfigSchema,
  ProjectKeySchema,
  ProjectProfileSchema,
  SlugSchema,
  TeamIdSchema,
} from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization, STANDARD_ERRORS } from "../authorization.ts"
import { DeletedSchema } from "../schema/pagination.ts"
import { ProjectKeyParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const ProjectListItemSchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
  canWrite: Schema.Boolean,
  canAdmin: Schema.Boolean,
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const teamIds = Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, MAX_PROJECT_TEAMS))
const positiveQuota = Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0)))

export const projectsGroup = HttpApiGroup.make("projects")
  .add(
    HttpApiEndpoint.patch("updateProject", "/", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({
        slug: Schema.optionalKey(SlugSchema),
        platform: Schema.optionalKey(Schema.String),
        teamIds: Schema.optionalKey(teamIds),
      }),
      success: ProjectListItemSchema,
    }),
    HttpApiEndpoint.delete("deleteProject", "/", {
      params: ProjectParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.get("getProjectConfig", "/config", {
      params: ProjectParamsSchema,
      success: ProjectConfigSchema,
    }),
    HttpApiEndpoint.patch("updateProjectConfig", "/config", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({
        projectRoot: Schema.optionalKey(Schema.OptionFromNullOr(Schema.NonEmptyString)),
        eventQuotaPerHour: Schema.optionalKey(positiveQuota),
        transactionQuotaPerHour: Schema.optionalKey(positiveQuota),
        allowedDomains: Schema.optionalKey(FilterPatternListSchema),
        filters: Schema.optionalKey(InboundFiltersPatchSchema),
      }),
      success: ProjectConfigSchema,
    }),
    HttpApiEndpoint.get("listProjectKeys", "/keys", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ keys: Schema.Array(ProjectKeySchema) }),
    }),
    HttpApiEndpoint.post("createProjectKey", "/keys", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ name: Schema.optionalKey(Schema.String) }),
      success: ProjectKeySchema,
    }),
    HttpApiEndpoint.patch("updateProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      payload: Schema.Struct({
        name: Schema.optionalKey(Schema.String),
        enabled: Schema.optionalKey(Schema.Boolean),
      }),
      success: ProjectKeySchema,
    }),
    HttpApiEndpoint.delete("deleteProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      success: DeletedSchema,
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("listProjects", "/api/projects", {
      query: Schema.Struct({ organizationId: OrganizationIdSchema }),
      success: Schema.Struct({ projects: Schema.Array(ProjectListItemSchema) }),
      error: STANDARD_ERRORS,
    }),
    HttpApiEndpoint.post("createProject", "/api/projects", {
      payload: Schema.Struct({
        organizationId: OrganizationIdSchema,
        slug: SlugSchema,
        platform: Schema.optionalKey(Schema.String),
        teamIds,
      }),
      success: ProjectListItemSchema,
      error: STANDARD_ERRORS,
    }),
  )
