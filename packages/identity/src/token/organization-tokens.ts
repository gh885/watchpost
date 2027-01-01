import type { UnavailableError } from "@watchpost/failure"
import { Db, atDatabase } from "@watchpost/postgres"
import type { Slug } from "@watchpost/projects"
import { and, desc, eq, isNull } from "drizzle-orm"
import { Effect } from "effect"

import { invalidFailure } from "../failure.ts"
import { organizations } from "../organization/schema.ts"
import type { UserToken } from "./model.ts"
import { decodeUserTokens, tokenSummarySelection } from "./projections.ts"
import { authTokenProjects, authTokens } from "./schema.ts"
import type { UserTokenError } from "./user-token-store.ts"

export const listOrganizationTokens = Effect.fn("identity.listOrganizationTokens")(function* (
  organization: Slug,
): Effect.fn.Return<readonly UserToken[], UserTokenError, Db> {
  const db = yield* Db
  const [org] = yield* db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, organization))
    .limit(1)
    .pipe(atDatabase)
  if (org === undefined) return yield* invalidFailure(`组织不存在: ${organization}`)
  return yield* db
    .select(tokenSummarySelection)
    .from(authTokens)
    .leftJoin(authTokenProjects, eq(authTokenProjects.tokenId, authTokens.id))
    .where(and(eq(authTokens.organizationId, org.id), isNull(authTokens.userId)))
    .groupBy(authTokens.id)
    .orderBy(desc(authTokens.createdAt))
    .pipe(atDatabase, Effect.flatMap(decodeUserTokens))
})

export const revokeAuthToken = Effect.fn("identity.revokeAuthToken")(function* (
  tokenId: string,
): Effect.fn.Return<boolean, UnavailableError, Db> {
  const rows = yield* (yield* Db)
    .delete(authTokens)
    .where(eq(authTokens.id, tokenId))
    .returning({ id: authTokens.id })
    .pipe(atDatabase)
  return rows.length > 0
})
