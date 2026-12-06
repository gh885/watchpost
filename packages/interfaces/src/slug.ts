import { Schema } from "effect"

export const SlugSchema = Schema.String.check(
  Schema.isMaxLength(50),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
)

export type Slug = typeof SlugSchema.Type
