import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import { type OrganizationId, type TeamId } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"
import type { OrgRole } from "./identity.ts"

export class MembershipError extends Schema.TaggedError<
  MembershipError,
  { readonly brand: unique symbol }
>()("MembershipError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

export class MembershipStore extends Context.Service<
  MembershipStore,
  {
    readonly role: (
      organizationId: OrganizationId,
      userId: string,
    ) => Effect.Effect<Option.Option<OrgRole>, MembershipError>
    readonly inTeams: (
      userId: string,
      teamIds: readonly TeamId[],
    ) => Effect.Effect<boolean, MembershipError>
  }
>()("watchpost/identity/MembershipStore") {}
