import {
  CreateProjectInputSchema,
  InboundFiltersPatchSchema,
  OrganizationIdSchema,
  ProjectConfigSchema,
  ProjectKeySchema,
  ProjectSummarySchema,
} from "@watchpost/projects"
import { Schema, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope, STANDARD_ERRORS } from "../authorization.ts"
import { DeletedSchema } from "../schema/pagination.ts"
import { ProjectKeyParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const ProjectListItemSchema = Schema.Struct({
  ...ProjectSummarySchema.fields,
  canWrite: Schema.Boolean,
  canAdmin: Schema.Boolean,
}).annotate({
  identifier: "ProjectListItem",
  title: "项目列表项",
  description: "项目档案、所属团队与当前用户权限",
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const projectUpdatePayload = Schema.Struct({
  ...Struct.pick(CreateProjectInputSchema.fields, ["slug", "teamIds"]),
  platform: Schema.String,
})
  .mapFields(Struct.map(Schema.optionalKey))
  .check(
    Schema.makeFilter(
      (payload) =>
        payload.slug !== undefined ||
        payload.platform !== undefined ||
        payload.teamIds !== undefined,
    ),
  )
  .annotate({
    identifier: "ProjectUpdatePayload",
    title: "更新项目载荷",
    description: "项目基本信息的部分更新",
  })

const projectConfigPatchPayload = Schema.Struct({
  projectRoot: Schema.optionalKey(Schema.OptionFromNullOr(Schema.NonEmptyString)),
  eventQuotaPerHour: Schema.optionalKey(ProjectConfigSchema.fields.eventQuotaPerHour),
  transactionQuotaPerHour: Schema.optionalKey(ProjectConfigSchema.fields.transactionQuotaPerHour),
  allowedDomains: Schema.optionalKey(ProjectConfigSchema.fields.allowedDomains),
  filters: Schema.optionalKey(InboundFiltersPatchSchema),
})
  .check(
    Schema.makeFilter(
      (payload) =>
        payload.projectRoot !== undefined ||
        payload.eventQuotaPerHour !== undefined ||
        payload.transactionQuotaPerHour !== undefined ||
        payload.allowedDomains !== undefined ||
        (payload.filters !== undefined && Object.keys(payload.filters).length > 0),
    ),
  )
  .annotate({
    identifier: "ProjectConfigPatchPayload",
    title: "项目配置补丁载荷",
    description: "项目配置的部分更新",
  })

const projectKeyUpdatePayload = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
})
  .check(
    Schema.makeFilter((payload) => payload.name !== undefined || payload.enabled !== undefined),
  )
  .annotate({
    identifier: "ProjectKeyUpdatePayload",
    title: "更新项目密钥载荷",
    description: "项目密钥状态或名称的部分更新",
  })

const projectKeyCreatePayload = projectKeyUpdatePayload
  .mapFields((fields) => Struct.pick(fields, ["name"]))
  .annotate({
    identifier: "ProjectKeyCreatePayload",
    title: "创建项目密钥载荷",
    description: "项目密钥创建载荷",
  })

const createProjectPayload = Schema.Struct({
  ...Struct.omit(CreateProjectInputSchema.fields, ["platform"]),
  platform: Schema.optionalKey(Schema.String),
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
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "更新项目"),
    HttpApiEndpoint.delete("deleteProject", "/", {
      params: ProjectParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "删除项目"),
    HttpApiEndpoint.get("getProjectConfig", "/config", {
      params: ProjectParamsSchema,
      success: ProjectConfigSchema,
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "获取项目配置"),
    HttpApiEndpoint.patch("updateProjectConfig", "/config", {
      params: ProjectParamsSchema,
      payload: projectConfigPatchPayload,
      success: ProjectConfigSchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "更新项目配置"),
    HttpApiEndpoint.get("listProjectKeys", "/keys", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ keys: Schema.Array(ProjectKeySchema) }),
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "列出项目密钥"),
    HttpApiEndpoint.post("createProjectKey", "/keys", {
      params: ProjectParamsSchema,
      payload: projectKeyCreatePayload,
      success: ProjectKeySchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "创建项目密钥"),
    HttpApiEndpoint.patch("updateProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      payload: projectKeyUpdatePayload,
      success: ProjectKeySchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "更新项目密钥"),
    HttpApiEndpoint.delete("deleteProjectKey", "/keys/:publicKey", {
      params: ProjectKeyParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "删除项目密钥"),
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
