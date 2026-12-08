import { FAILURE_FIELDS, type FailureCode } from "@watchpost/model"
import { type OrganizationId, type TeamId } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"
import type { OrgRole } from "./identity.ts"

const MEMBERSHIP_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
] as const satisfies readonly FailureCode[]

const MembershipFailureCodeSchema = Schema.Literals(MEMBERSHIP_FAILURE_CODES)

export class MembershipError extends Schema.TaggedError<
  MembershipError,
  { readonly brand: unique symbol }
>()("MembershipError", {
  ...FAILURE_FIELDS,
  code: MembershipFailureCodeSchema,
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
