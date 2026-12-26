import { SlugSchema } from "@watchpost/contract"
import { Schema } from "effect"

import { trimmedFilteredStringSchema } from "#/shared/schema.ts"

export const projectSlugSchema = trimmedFilteredStringSchema((value) =>
  Schema.is(SlugSchema)(value) ? true : "slugInvalid",
)
