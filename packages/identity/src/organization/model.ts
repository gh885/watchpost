import { OrganizationIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const OrganizationRefSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: Schema.String,
  name: Schema.String,
})

export type OrganizationRef = typeof OrganizationRefSchema.Type
