import { SlugSchema } from "@watchpost/contract"
import { Schema } from "effect"

export const decodeSlug = Schema.decodeUnknownOption(SlugSchema)
