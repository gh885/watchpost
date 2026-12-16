import { OutcomeSchema } from "@watchpost/inbox"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects"
import { UsageBucketSchema, UsageGroupBySchema } from "@watchpost/wire"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization, STANDARD_ERRORS } from "../authorization.ts"
import { timeRangeFields } from "../schema/filters.ts"
import { ProjectParamsSchema } from "../schema/params.ts"

const opt = Schema.optionalKey
const maybe = Schema.OptionFromNullOr

const UsageGroupSchema = Schema.Struct({
  outcome: maybe(OutcomeSchema),
  reason: maybe(Schema.String),
  projectId: maybe(ProjectIdSchema),
  series: Schema.Array(Schema.Int),
  totals: Schema.Int,
})

export const usageGroup = HttpApiGroup.make("usage")
  .add(
    HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
      params: ProjectParamsSchema,
      query: Schema.Struct(timeRangeFields),
      success: Schema.Struct({
        buckets: Schema.Array(UsageBucketSchema),
        quota: maybe(Schema.Int),
      }),
    }),
  )
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("getOrganizationUsage", "/api/organizations/:organizationId/usage", {
      params: Schema.Struct({ organizationId: OrganizationIdSchema }),
      query: Schema.Struct({
        ...timeRangeFields,
        intervalSeconds: opt(Schema.Int.check(Schema.isBetween({ minimum: 60, maximum: 86_400 }))),
        groupBy: opt(Schema.Array(UsageGroupBySchema)),
        projectIds: opt(Schema.Array(ProjectIdSchema)),
      }),
      success: Schema.Struct({
        start: Schema.Finite,
        end: Schema.Finite,
        intervalSeconds: Schema.Int,
        intervals: Schema.Array(Schema.Finite),
        groups: Schema.Array(UsageGroupSchema),
      }),
      error: STANDARD_ERRORS,
    }),
  )
