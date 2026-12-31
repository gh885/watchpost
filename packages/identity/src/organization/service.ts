import { DeniedError, type CorruptError, type UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { OrganizationId, TeamId } from "@watchpost/projects"
import { Context, Effect, type Option } from "effect"

import type { OrgRole } from "../access/permissions.ts"
import type { OrganizationRef } from "./model.ts"

export type MembershipError = CorruptError | UnavailableError

/** @effect-expect-leaking Db */
export class MembershipStore extends Context.Service<
  MembershipStore,
  {
    readonly role: (
      organizationId: OrganizationId,
      userId: string,
    ) => Effect.Effect<Option.Option<OrgRole>, MembershipError, Db>
    readonly teams: (
      userId: string,
      teamIds: readonly TeamId[],
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError, Db>
    readonly organizationTeams: (
      organizationId: OrganizationId,
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError, Db>
  }
>()("watchpost/identity/MembershipStore") {}

export const requireOrganizationTeams = Effect.fn("identity.requireOrganizationTeams")(function* (
  organizationId: OrganizationId,
  teamIds: readonly TeamId[],
): Effect.fn.Return<void, DeniedError | MembershipError, MembershipStore | Db> {
  if (teamIds.length === 0) return yield* Effect.void
  const memberships = yield* MembershipStore
  const allowed = yield* memberships.organizationTeams(organizationId)
  if (!teamIds.every((teamId) => allowed.has(teamId))) {
    return yield* new DeniedError({ detail: "team 不属于该组织" })
  }
  return yield* Effect.void
})

export type OrganizationError = CorruptError | UnavailableError

export class OrganizationStore extends Context.Service<
  OrganizationStore,
  {
    readonly resolve: (
      reference: string,
    ) => Effect.Effect<Option.Option<OrganizationRef>, OrganizationError, Db>
  }
>()("watchpost/identity/OrganizationStore") {}
