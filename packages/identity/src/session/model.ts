import { Schema } from "effect"

const EMAIL_PATTERN = /^[^\s@<>(),;:\\"[\]]+@[^\s@<>(),;:\\"[\]]+\.[^\s@<>(),;:\\"[\]]+$/u
export const EmailSchema = Schema.String.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(254),
  Schema.isPattern(EMAIL_PATTERN),
)

export const SOCIAL_PROVIDER_VALUES = ["google", "github"] as const
export const SocialProviderSchema = Schema.Literals(SOCIAL_PROVIDER_VALUES)
export type SocialProvider = typeof SocialProviderSchema.Type

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  activeOrganizationId: Schema.OptionFromNullOr(Schema.String),
})
export type Session = typeof SessionSchema.Type
