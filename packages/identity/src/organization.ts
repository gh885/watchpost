import type { CorruptError, UnavailableError } from "@watchpost/failure"
import { OrganizationIdSchema } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"

export type OrganizationError = CorruptError | UnavailableError

export const OrganizationRefSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: Schema.String,
  name: Schema.String,
})

export type OrganizationRef = typeof OrganizationRefSchema.Type

export class OrganizationStore extends Context.Service<
  OrganizationStore,
  {
    readonly resolve: (
      reference: string,
    ) => Effect.Effect<Option.Option<OrganizationRef>, OrganizationError>
  }
>()("watchpost/identity/OrganizationStore") {}
