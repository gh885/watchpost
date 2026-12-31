import { Schema } from "effect"

export const SOCIAL_PROVIDER_VALUES = ["google", "github"] as const
export const SocialProviderSchema = Schema.Literals(SOCIAL_PROVIDER_VALUES)
export type SocialProvider = typeof SocialProviderSchema.Type

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  activeOrganizationId: Schema.OptionFromNullOr(Schema.String),
})
export type Session = typeof SessionSchema.Type
