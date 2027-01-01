import { DeniedError, type CorruptError, type UnavailableError } from "@watchpost/failure"
import { Db, atDatabase, decodeFirst, decodeRows } from "@watchpost/postgres"
import { type OrganizationId, TeamIdSchema, type TeamId } from "@watchpost/wire"
import { and, eq, inArray } from "drizzle-orm"
import { Context, Effect, Layer, Option, Schema } from "effect"

import { OrgRoleSchema, type OrgRole } from "../access/permissions.ts"
import { organizationMembers, teamMembers, teams } from "./schema.ts"

export type MembershipError = CorruptError | UnavailableError

const decodeRoleFirst = decodeFirst(Schema.Struct({ role: OrgRoleSchema }))
const decodeTeamIds = decodeRows(TeamIdSchema)

const toTeamSet = (rows: readonly { readonly teamId: string }[]) =>
  decodeTeamIds(rows.map((row) => row.teamId)).pipe(
    Effect.map((ids): ReadonlySet<TeamId> => new Set(ids)),
  )

/** @effect-expect-leaking Db */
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
>()("watchpost/identity/MembershipStore") {
  static readonly layer = Layer.succeed(
    MembershipStore,
    MembershipStore.of({
      role: Effect.fn("MembershipStore.role")(function* (organizationId, userId) {
        const db = yield* Db
        return yield* db
          .select({ role: organizationMembers.role })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.userId, userId),
            ),
          )
          .limit(1)
          .pipe(atDatabase, Effect.flatMap(decodeRoleFirst), Effect.map(Option.map((r) => r.role)))
      }),
      teams: Effect.fn("MembershipStore.teams")(function* (userId, teamIds) {
        if (teamIds.length === 0) return new Set<TeamId>()
        const db = yield* Db
        return yield* db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [...teamIds])))
          .pipe(atDatabase, Effect.flatMap(toTeamSet))
      }),
      organizationTeams: Effect.fn("MembershipStore.organizationTeams")(function* (organizationId) {
        const db = yield* Db
        return yield* db
          .select({ teamId: teams.id })
          .from(teams)
          .where(eq(teams.organizationId, organizationId))
          .pipe(atDatabase, Effect.flatMap(toTeamSet))
      }),
    }),
  )
}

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
