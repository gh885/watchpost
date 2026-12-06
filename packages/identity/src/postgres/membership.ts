import { Db } from "@watchpost/postgres"
import { and, eq, inArray } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { OrgRoleSchema } from "../identity.ts"
import { MembershipError, MembershipStore } from "../membership.ts"
import { organizationMembers, teamMembers } from "./schema.ts"

const unavailable = (cause: unknown) => new MembershipError({ code: "Unavailable", cause })

export const membershipStore = Layer.effect(
  MembershipStore,
  Effect.gen(function* () {
    const db = yield* Db
    const decodeRole = (input: unknown) =>
      Schema.decodeUnknownEffect(OrgRoleSchema)(input).pipe(
        Effect.mapError((cause) => new MembershipError({ code: "Corrupt", cause })),
      )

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
      inTeams: Effect.fn("MembershipStore.inTeams")(function* (userId, teamIds) {
        if (teamIds.length === 0) return false
        const rows = yield* db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [...teamIds])))
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        return rows.length > 0
      }),
    })
  }),
)
