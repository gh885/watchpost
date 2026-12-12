import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import type { OrganizationId, TeamId } from "@watchpost/projects/model"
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
    readonly teams: (
      userId: string,
      teamIds: readonly TeamId[],
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError>
    readonly organizationTeams: (
      organizationId: OrganizationId,
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError>
  }
>()("watchpost/identity/MembershipStore") {}
