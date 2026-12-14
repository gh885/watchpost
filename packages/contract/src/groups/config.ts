import { SocialProviderSchema } from "@watchpost/identity/provider"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { TimestampSchema } from "../schema/vocabulary.ts"

export const configGroup = HttpApiGroup.make("config").add(
  HttpApiEndpoint.get("getConfig", "/api/config", {
    success: Schema.Struct({
      socialProviders: Schema.Array(SocialProviderSchema),
      eventRetentionStart: TimestampSchema,
    }),
  }),
)
