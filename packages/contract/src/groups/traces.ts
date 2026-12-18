import { TraceErrorSchema } from "@watchpost/eventstore"
import { TraceIdSchema, TraceSpanSchema } from "@watchpost/traces"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { projectParams } from "../schema/params.ts"

const TraceParamsSchema = projectParams({ traceId: TraceIdSchema })

export const TraceResponseSchema = Schema.Struct({
  trace_id: TraceIdSchema,
  spans: Schema.Array(TraceSpanSchema),
  errors: Schema.Array(TraceErrorSchema),
})
export type TraceResponse = typeof TraceResponseSchema.Type

export const tracesGroup = HttpApiGroup.make("traces")
  .add(
    HttpApiEndpoint.get("getTrace", "/:traceId", {
      params: TraceParamsSchema,
      success: TraceResponseSchema,
    }),
  )
  .prefix("/api/:projectId/traces")
  .middleware(Authorization)
