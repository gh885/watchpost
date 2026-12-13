import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import { Db } from "@watchpost/postgres"
import { and, eq, inArray } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { type TeamId, TeamIdSchema } from "@watchpost/projects/model"
import { OrgRoleSchema } from "../identity.ts"
import { MembershipStore } from "../membership.ts"
import { organizationMembers, teamMembers, teams } from "./schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const decodeRole = (input: string) =>
  Schema.decodeUnknownEffect(OrgRoleSchema)(input).pipe(
    Effect.mapError((cause) => withCause(new CorruptError(), cause)),
  )

export const membershipStore = Layer.effect(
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
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return Option.none()
        const role = yield* decodeRole(row.role)
        return Option.some(role)
      }),
      teams: Effect.fn("MembershipStore.teams")(function* (userId, teamIds) {
        if (teamIds.length === 0) return new Set<TeamId>()
        const rows = yield* db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [...teamIds])))
          .pipe(Effect.mapError(unavailable))
        const memberTeams = yield* Schema.decodeEffect(Schema.Array(TeamIdSchema))(
          rows.map((row) => row.teamId),
        ).pipe(Effect.mapError((cause) => withCause(new CorruptError(), cause)))
        return new Set(memberTeams)
      }),
      organizationTeams: Effect.fn("MembershipStore.organizationTeams")(function* (organizationId) {
        const rows = yield* db
          .select({ teamId: teams.id })
          .from(teams)
          .where(eq(teams.organizationId, organizationId))
          .pipe(Effect.mapError(unavailable))
        return new Set(
          yield* Schema.decodeEffect(Schema.Array(TeamIdSchema))(
            rows.map((row) => row.teamId),
          ).pipe(Effect.mapError((cause) => withCause(new CorruptError(), cause))),
        )
      }),
    })
  }),
)
