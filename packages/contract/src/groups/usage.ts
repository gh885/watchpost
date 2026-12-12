import { UsageBucketSchema } from "@watchpost/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "../authorization.ts"
import { ProjectParamsSchema } from "../schema/params.ts"
import { TimestampSchema } from "../schema/vocabulary.ts"

const usageQuery = Schema.Struct({
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
})

const getUsageEndpoint = HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
  params: ProjectParamsSchema,
  query: usageQuery,
  success: Schema.Struct({
    buckets: Schema.Array(UsageBucketSchema),
    quota: Schema.OptionFromNullOr(Schema.Int),
  }),
}).middleware(Authorization)

export const usageGroup = HttpApiGroup.make("usage").add(getUsageEndpoint)

export type GetUsageArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getUsageEndpoint>["Type"]
  readonly query: HttpApiEndpoint.Query<typeof getUsageEndpoint>["Type"]
}
