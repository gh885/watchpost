import { type CorruptError, type UnavailableError } from "@watchpost/failure"
import type { OrganizationId, TeamId } from "@watchpost/projects/model"
import { Context, type Effect, type Option } from "effect"

import type { OrgRole } from "./identity.ts"

export type MembershipError = CorruptError | UnavailableError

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
