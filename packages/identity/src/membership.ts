import {
  FAILURE_FIELDS,
  type FailureCode,
  type OrganizationId,
  type TeamId,
} from "@watchpost/interfaces"
import { Context, type Effect, type Option, Schema } from "effect"
import type { OrgRole } from "./identity.ts"

const MEMBERSHIP_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
] as const satisfies ReadonlyArray<FailureCode>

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
      teamIds: ReadonlyArray<TeamId>,
    ) => Effect.Effect<boolean, MembershipError>
  }
>()("watchpost/identity/MembershipStore") {}
