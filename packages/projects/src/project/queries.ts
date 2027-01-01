import { type Queryable, atDatabase } from "@watchpost/postgres"
import { inArray } from "drizzle-orm"
import { Effect } from "effect"

import { projects } from "./schema.ts"

export const projectsByIds = Effect.fn("projects.byIds")(function* (
  db: Queryable,
  projectIds: readonly string[],
) {
  if (projectIds.length === 0) return []
  return yield* db
    .select({
      id: projects.id,
      organizationId: projects.organizationId,
      slug: projects.slug,
      enabled: projects.enabled,
    })
    .from(projects)
    .where(inArray(projects.id, projectIds))
    .pipe(atDatabase)
})
