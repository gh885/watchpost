import { TimestampSchema } from "@watchpost/events/interfaces"
import { SocialProviderSchema } from "@watchpost/identity"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

export const configGroup = HttpApiGroup.make("config").add(
  HttpApiEndpoint.get("getConfig", "/api/config", {
    success: Schema.Struct({
      socialProviders: Schema.Array(SocialProviderSchema),
      eventRetentionStart: TimestampSchema,
    }),
  }),
)
