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
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, STANDARD_ERRORS } from "../authorization.ts"
import { DeletedSchema } from "../schema/pagination.ts"
import { ProjectKeyParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const ProjectListItemSchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
  canWrite: Schema.Boolean,
  canAdmin: Schema.Boolean,
}).annotate({
  identifier: "ProjectListItem",
  title: "项目列表项",
  description: "项目档案、所属团队与当前用户权限",
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const teamIds = Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, MAX_PROJECT_TEAMS))
const positiveQuota = Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0)))

const projectUpdatePayload = Schema.Struct({
  slug: Schema.optionalKey(SlugSchema),
  platform: Schema.optionalKey(Schema.String),
  teamIds: Schema.optionalKey(teamIds),
}).annotate({
  identifier: "ProjectUpdatePayload",
  title: "更新项目载荷",
  description: "项目基本信息的部分更新",
})

const projectConfigPatchPayload = Schema.Struct({
  projectRoot: Schema.optionalKey(Schema.OptionFromNullOr(Schema.NonEmptyString)),
  eventQuotaPerHour: Schema.optionalKey(positiveQuota),
  transactionQuotaPerHour: Schema.optionalKey(positiveQuota),
  allowedDomains: Schema.optionalKey(FilterPatternListSchema),
  filters: Schema.optionalKey(InboundFiltersPatchSchema),
}).annotate({
  identifier: "ProjectConfigPatchPayload",
  title: "项目配置补丁载荷",
  description: "项目配置的部分更新",
})

const projectKeyCreatePayload = Schema.Struct({ name: Schema.optionalKey(Schema.String) }).annotate(
  {
    identifier: "ProjectKeyCreatePayload",
    title: "创建项目密钥载荷",
    description: "项目密钥创建载荷",
  },
)

const projectKeyUpdatePayload = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
}).annotate({
  identifier: "ProjectKeyUpdatePayload",
  title: "更新项目密钥载荷",
  description: "项目密钥状态或名称的部分更新",
})

const createProjectPayload = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: Schema.optionalKey(Schema.String),
  teamIds,
}).annotate({
  identifier: "CreateProjectPayload",
  title: "创建项目载荷",
  description: "在组织下创建项目的载荷",
})

export const projectsGroup = HttpApiGroup.make("projects")
  .add(
    HttpApiEndpoint.patch("updateProject", "/", {
      params: ProjectParamsSchema,
      payload: projectUpdatePayload,
      success: ProjectListItemSchema,
    }).annotate(OpenApi.Summary, "更新项目"),
    HttpApiEndpoint.delete("deleteProject", "/", {
      params: ProjectParamsSchema,
      success: DeletedSchema,
    }).annotate(OpenApi.Summary, "删除项目"),
    HttpApiEndpoint.get("getProjectConfig", "/config", {
      params: ProjectParamsSchema,
      success: ProjectConfigSchema,
    }).annotate(OpenApi.Summary, "获取项目配置"),
    HttpApiEndpoint.patch("updateProjectConfig", "/config", {
      params: ProjectParamsSchema,
      payload: projectConfigPatchPayload,
      success: ProjectConfigSchema,
    }).annotate(OpenApi.Summary, "更新项目配置"),
    HttpApiEndpoint.get("listProjectKeys", "/keys", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ keys: Schema.Array(ProjectKeySchema) }),
    }).annotate(OpenApi.Summary, "列出项目密钥"),
    HttpApiEndpoint.post("createProjectKey", "/keys", {
      params: ProjectParamsSchema,
      payload: projectKeyCreatePayload,
      success: ProjectKeySchema,
    }).annotate(OpenApi.Summary, "创建项目密钥"),
    HttpApiEndpoint.patch("updateProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      payload: projectKeyUpdatePayload,
      success: ProjectKeySchema,
    }).annotate(OpenApi.Summary, "更新项目密钥"),
    HttpApiEndpoint.delete("deleteProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      success: DeletedSchema,
    }).annotate(OpenApi.Summary, "删除项目密钥"),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("listProjects", "/api/projects", {
      query: Schema.Struct({ organizationId: OrganizationIdSchema }),
      success: Schema.Struct({ projects: Schema.Array(ProjectListItemSchema) }),
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "列出组织项目"),
    HttpApiEndpoint.post("createProject", "/api/projects", {
      payload: createProjectPayload,
      success: ProjectListItemSchema,
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "创建项目"),
  )
  .annotate(OpenApi.Title, "项目")
  .annotate(OpenApi.Description, "项目、项目配置与入站密钥")
