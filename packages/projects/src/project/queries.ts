import { type Queryable, TxDb, atDatabase } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { inArray } from "drizzle-orm"
import { Effect } from "effect"

import { enabledProject } from "./mutations.ts"
import { projects } from "./schema.ts"

export const lockEnabledProject = Effect.fn("projects.lockEnabled")(function* (
  projectId: ProjectId,
) {
  const db = yield* TxDb
  const [row] = yield* db
    .select({ id: projects.id })
    .from(projects)
    .where(enabledProject(projectId))
    .for("share")
    .pipe(atDatabase)
  return row !== undefined
})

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
