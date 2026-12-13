import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import { Db } from "@watchpost/postgres"
import { type OrganizationId, type TeamId, TeamIdSchema } from "@watchpost/projects/model"
import { eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import type { MembershipError } from "../membership.ts"
import { teams } from "./schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

export const organizationTeamIds = Effect.fn("identity.organizationTeamIds")(function* (
  organizationId: OrganizationId,
): Effect.fn.Return<ReadonlySet<TeamId>, MembershipError, Db> {
  const db = yield* Db
  const rows = yield* db
    .select({ teamId: teams.id })
    .from(teams)
    .where(eq(teams.organizationId, organizationId))
    .pipe(Effect.mapError(unavailable))
  const teamIds = yield* Schema.decodeEffect(Schema.Array(TeamIdSchema))(
    rows.map((row) => row.teamId),
  ).pipe(Effect.mapError(corrupt))
  return new Set(teamIds)
})
