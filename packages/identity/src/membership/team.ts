import { Db, atDecode, atDatabase } from "@watchpost/postgres"
import { type OrganizationId, type TeamId, TeamIdSchema } from "@watchpost/projects"
import { eq } from "drizzle-orm"
import { Effect, Schema } from "effect"

import { teams } from "../organization/tables.ts"
import type { MembershipError } from "./service.ts"

export const organizationTeamIds = Effect.fn("identity.organizationTeamIds")(function* (
  organizationId: OrganizationId,
): Effect.fn.Return<ReadonlySet<TeamId>, MembershipError, Db> {
  const db = yield* Db
  const rows = yield* db
    .select({ teamId: teams.id })
    .from(teams)
    .where(eq(teams.organizationId, organizationId))
    .pipe(atDatabase)
  const teamIds = yield* Schema.decodeEffect(Schema.Array(TeamIdSchema))(
    rows.map((row) => row.teamId),
  ).pipe(atDecode)
  return new Set(teamIds)
})
