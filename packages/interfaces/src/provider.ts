import { Schema } from "effect"

export const SOCIAL_PROVIDER_VALUES = ["google", "github"] as const

export const SocialProviderSchema = Schema.Literals(SOCIAL_PROVIDER_VALUES)

export type SocialProvider = typeof SocialProviderSchema.Type
