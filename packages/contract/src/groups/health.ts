import { UnavailableError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

const HealthStatusSchema = Schema.Struct({ ok: Schema.Boolean })

export const healthGroup = HttpApiGroup.make("health")
  .add(
    HttpApiEndpoint.get("health", "/health", {
      success: HealthStatusSchema,
    }),
  )
  .add(
    HttpApiEndpoint.get("ready", "/ready", {
      success: HealthStatusSchema,
      error: [UnavailableError],
    }),
  )
