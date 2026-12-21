import { DataCategorySchema, UsageSeriesSchema } from "@watchpost/inbox"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects"
import { UsageBucketSchema, UsageGroupBySchema } from "@watchpost/wire"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization, STANDARD_ERRORS } from "../authorization.ts"
import { timeRangeFields } from "../schema/filters.ts"
import { ProjectParamsSchema } from "../schema/params.ts"

export const ProjectUsageResponseSchema = Schema.Struct({
  buckets: Schema.Array(UsageBucketSchema),
  quota: Schema.OptionFromNullOr(Schema.Int),
  transactionQuota: Schema.OptionFromNullOr(Schema.Int),
})

export const OrganizationUsageResponseSchema = UsageSeriesSchema

export const usageGroup = HttpApiGroup.make("usage")
  .add(
    HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...timeRangeFields,
        category: Schema.optionalKey(DataCategorySchema),
      }),
      success: ProjectUsageResponseSchema,
    }),
  )
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("getOrganizationUsage", "/api/organizations/:organizationId/usage", {
      params: Schema.Struct({ organizationId: OrganizationIdSchema }),
      query: Schema.Struct({
        ...timeRangeFields,
        intervalSeconds: Schema.optionalKey(
          Schema.Int.check(Schema.isBetween({ minimum: 60, maximum: 86_400 })),
        ),
        groupBy: Schema.optionalKey(Schema.Array(UsageGroupBySchema)),
        projectIds: Schema.optionalKey(Schema.Array(ProjectIdSchema)),
        category: Schema.optionalKey(Schema.Array(DataCategorySchema)),
      }),
      success: OrganizationUsageResponseSchema,
      error: STANDARD_ERRORS,
    }),
  )
