import { UsageBucketSchema } from "@watchpost/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { TimestampSchema } from "./vocabulary.ts"

const params = Schema.Struct({ projectId: ProjectIdSchema })

const query = Schema.Struct({
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
})

export type GetUsageArgs = {
  readonly params: typeof params.Type
  readonly query: typeof query.Type
}

export const usageGroup = HttpApiGroup.make("usage").add(
  HttpApiEndpoint.get("getUsage", "/api/:projectId/usage", {
    params,
    query,
    success: Schema.Struct({
      buckets: Schema.Array(UsageBucketSchema),
      quota: Schema.OptionFromNullOr(Schema.Int),
    }),
  }).middleware(Authorization),
)
