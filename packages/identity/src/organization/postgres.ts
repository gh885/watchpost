import { Db, atDatabase, decodeFirst, decodeRows } from "@watchpost/postgres"
import { OrganizationIdSchema, type TeamId, TeamIdSchema } from "@watchpost/projects"
import { and, eq, inArray, or } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { OrgRoleSchema } from "../access/permissions.ts"
import { OrganizationRefSchema } from "./model.ts"
import { MembershipStore, OrganizationStore } from "./service.ts"
import { organizationMembers, organizations, teamMembers, teams } from "./tables.ts"

const decodeRefFirst = decodeFirst(OrganizationRefSchema)
const decodeRoleFirst = decodeFirst(Schema.Struct({ role: OrgRoleSchema }))
const decodeTeamIds = decodeRows(TeamIdSchema)

const toTeamSet = (rows: readonly { readonly teamId: string }[]) =>
  decodeTeamIds(rows.map((row) => row.teamId)).pipe(
    Effect.map((ids): ReadonlySet<TeamId> => new Set(ids)),
  )

export const organizationStoreLayer = Layer.effect(
  OrganizationStore,
  Effect.map(Db, (db) =>
    OrganizationStore.of({
      resolve: Effect.fn("OrganizationStore.resolve")(function* (reference) {
        const asId = Schema.decodeOption(OrganizationIdSchema)(reference)
        return yield* db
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
          .pipe(atDatabase, Effect.flatMap(decodeRefFirst))
      }),
    }),
  ),
)

export const membershipStoreLayer = Layer.effect(
  MembershipStore,
  Effect.map(Db, (db) =>
    MembershipStore.of({
      role: Effect.fn("MembershipStore.role")(function* (organizationId, userId) {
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
        return yield* db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [...teamIds])))
          .pipe(atDatabase, Effect.flatMap(toTeamSet))
      }),
      organizationTeams: Effect.fn("MembershipStore.organizationTeams")(function* (organizationId) {
        return yield* db
          .select({ teamId: teams.id })
          .from(teams)
          .where(eq(teams.organizationId, organizationId))
          .pipe(atDatabase, Effect.flatMap(toTeamSet))
      }),
    }),
  ),
)
