import {
  DataCategorySchema,
  OUTCOME_BUCKET_SECONDS,
  USAGE_GROUP_BY_VALUES,
  UsageBucketSchema,
  UsageGroupBySchema,
  UsageSeriesSchema,
} from "@watchpost/inbox"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/wire"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope, STANDARD_ERRORS } from "../authorization.ts"
import { timeRangeFields, validEventRange } from "../schema/filters.ts"
import { IntervalSecondsSchema, MAX_PROJECT_FILTER } from "../schema/pagination.ts"
import { ProjectParamsSchema } from "../schema/params.ts"

const MAX_USAGE_CATEGORY_FILTER = 10

export const ProjectUsageResponseSchema = Schema.Struct({
  buckets: Schema.Array(UsageBucketSchema),
  quota: Schema.OptionFromNullOr(Schema.Int),
  transactionQuota: Schema.OptionFromNullOr(Schema.Int),
}).annotate({
  identifier: "ProjectUsageResponse",
  title: "项目用量响应",
  description: "项目用量分桶与配额",
})

export const OrganizationUsageResponseSchema = UsageSeriesSchema

export const usageGroup = HttpApiGroup.make("usage")
  .add(
    HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...timeRangeFields,
        category: Schema.optionalKey(DataCategorySchema),
      }).check(validEventRange),
      success: ProjectUsageResponseSchema,
    }).annotate(OpenApi.Summary, "获取项目用量"),
  )
  .annotateEndpoints(RequiredScope, "event:read")
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("getOrganizationUsage", "/api/organizations/:organizationId/usage", {
      params: Schema.Struct({ organizationId: OrganizationIdSchema }),
      query: Schema.Struct({
        ...timeRangeFields,
        intervalSeconds: Schema.optionalKey(
          IntervalSecondsSchema.check(Schema.isMultipleOf(OUTCOME_BUCKET_SECONDS)),
        ),
        groupBy: Schema.optionalKey(
          Schema.Array(UsageGroupBySchema).check(Schema.isMaxLength(USAGE_GROUP_BY_VALUES.length)),
        ),
        projectIds: Schema.optionalKey(
          Schema.Array(ProjectIdSchema).check(Schema.isMaxLength(MAX_PROJECT_FILTER)),
        ),
        category: Schema.optionalKey(
          Schema.Array(DataCategorySchema).check(Schema.isMaxLength(MAX_USAGE_CATEGORY_FILTER)),
        ),
      }).check(validEventRange),
      success: OrganizationUsageResponseSchema,
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "获取组织用量"),
  )
  .annotate(OpenApi.Title, "用量")
  .annotate(OpenApi.Description, "项目与组织的接入用量统计")
