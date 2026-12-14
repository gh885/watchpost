import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { OutcomeSchema } from "@watchpost/inbox/model"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects/model"
import { UsageBucketSchema, UsageGroupBySchema } from "@watchpost/wire"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { ProjectParamsSchema } from "../schema/params.ts"
import { TimestampSchema } from "../schema/vocabulary.ts"

const usageQuery = Schema.Struct({
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
})

const organizationParams = Schema.Struct({ organizationId: OrganizationIdSchema })

const organizationUsageQuery = Schema.Struct({
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
  intervalSeconds: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 60, maximum: 86_400 })),
  ),
  groupBy: Schema.optionalKey(Schema.Array(UsageGroupBySchema)),
  projectIds: Schema.optionalKey(Schema.Array(ProjectIdSchema)),
})

const UsageGroupSchema = Schema.Struct({
  outcome: Schema.OptionFromNullOr(OutcomeSchema),
  reason: Schema.OptionFromNullOr(Schema.String),
  projectId: Schema.OptionFromNullOr(ProjectIdSchema),
  series: Schema.Array(Schema.Int),
  totals: Schema.Int,
})

const getUsageEndpoint = HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
  params: ProjectParamsSchema,
  query: usageQuery,
  success: Schema.Struct({
    buckets: Schema.Array(UsageBucketSchema),
    quota: Schema.OptionFromNullOr(Schema.Int),
  }),
}).middleware(Authorization)

const getOrganizationUsageEndpoint = HttpApiEndpoint.get(
  "getOrganizationUsage",
  "/api/organizations/:organizationId/usage",
  {
    params: organizationParams,
    query: organizationUsageQuery,
    success: Schema.Struct({
      start: Schema.Finite,
      end: Schema.Finite,
      intervalSeconds: Schema.Int,
      intervals: Schema.Array(Schema.Finite),
      groups: Schema.Array(UsageGroupSchema),
    }),
    error: [
      UnauthenticatedError,
      DeniedError,
      InvalidError,
      CorruptError,
      NotFoundError,
      UnavailableError,
    ],
  },
)

export const usageGroup = HttpApiGroup.make("usage")
  .add(getUsageEndpoint)
  .add(getOrganizationUsageEndpoint)

export type GetUsageArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getUsageEndpoint>["Type"]
  readonly query: HttpApiEndpoint.Query<typeof getUsageEndpoint>["Type"]
}

export type GetOrganizationUsageArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getOrganizationUsageEndpoint>["Type"]
  readonly query: HttpApiEndpoint.Query<typeof getOrganizationUsageEndpoint>["Type"]
}
