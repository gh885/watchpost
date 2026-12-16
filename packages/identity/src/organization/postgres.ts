import { Db, type Queryable, atDatabase, atDecode } from "@watchpost/postgres"
import {
  type OrganizationId,
  OrganizationIdSchema,
  type TeamId,
  TeamIdSchema,
} from "@watchpost/projects"
import { and, eq, inArray, or } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { OrgRoleSchema, OrganizationRefSchema } from "../index.ts"
import { type MembershipError, MembershipStore, OrganizationStore } from "../service.ts"
import { organizationMembers, organizations, teamMembers, teams } from "./tables.ts"

const decodeRef = Schema.decodeEffect(OrganizationRefSchema)
const decodeRole = Schema.decodeUnknownEffect(OrgRoleSchema)
const decodeTeamIds = Schema.decodeEffect(Schema.Array(TeamIdSchema))

const queryOrganizationTeams = (db: Queryable, organizationId: OrganizationId) =>
  Effect.gen(function* () {
    const rows = yield* db
      .select({ teamId: teams.id })
      .from(teams)
      .where(eq(teams.organizationId, organizationId))
      .pipe(atDatabase)
    return new Set(yield* decodeTeamIds(rows.map((row) => row.teamId)).pipe(atDecode))
  })

export const organizationTeamIds = Effect.fn("identity.organizationTeamIds")(function* (
  organizationId: OrganizationId,
): Effect.fn.Return<ReadonlySet<TeamId>, MembershipError, Db> {
  return yield* queryOrganizationTeams(yield* Db, organizationId)
})

export const organizationStoreLayer = Layer.effect(
  OrganizationStore,
  Effect.gen(function* () {
    const db = yield* Db
    return OrganizationStore.of({
      resolve: Effect.fn("OrganizationStore.resolve")(function* (reference) {
        const asId = Schema.decodeOption(OrganizationIdSchema)(reference)
        const rows = yield* db
          .select({
            organizationId: organizations.id,
            slug: organizations.slug,
            name: organizations.name,
          })
          .from(organizations)
          .where(
            Option.isSome(asId)
              ? or(eq(organizations.id, asId.value), eq(organizations.slug, reference))
              : eq(organizations.slug, reference),
          )
          .limit(1)
          .pipe(atDatabase)
        const row = rows[0]
        if (row === undefined) return Option.none()
        return Option.some(yield* decodeRef(row).pipe(atDecode))
      }),
    })
  }),
)

export const membershipStoreLayer = Layer.effect(
  MembershipStore,
  Effect.gen(function* () {
    const db = yield* Db
    return MembershipStore.of({
      role: Effect.fn("MembershipStore.role")(function* (organizationId, userId) {
        const rows = yield* db
          .select({ role: organizationMembers.role })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.userId, userId),
            ),
          )
          .limit(1)
          .pipe(atDatabase)
        const row = rows[0]
        if (row === undefined) return Option.none()
        return Option.some(yield* decodeRole(row.role).pipe(atDecode))
      }),
      teams: Effect.fn("MembershipStore.teams")(function* (userId, teamIds) {
        if (teamIds.length === 0) return new Set<TeamId>()
        const rows = yield* db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [...teamIds])))
          .pipe(atDatabase)
        return new Set(yield* decodeTeamIds(rows.map((row) => row.teamId)).pipe(atDecode))
      }),
      organizationTeams: Effect.fn("MembershipStore.organizationTeams")(function* (organizationId) {
        return yield* queryOrganizationTeams(db, organizationId)
      }),
    })
  }),
)
