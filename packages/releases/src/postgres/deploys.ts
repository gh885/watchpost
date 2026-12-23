import { CorruptError } from "@watchpost/failure"
import { Db, atDatabase, toDate, toNullableDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { ReleaseId } from "../model.ts"
import type { DeployInput } from "../service.ts"
import { deploys, releaseProjectEnvironments } from "../tables.ts"
import { decodeDeploy, decodeDeploys, deployColumns } from "./projections.ts"

export const deployOps = {
  createDeploy: Effect.fn("ReleaseStore.createDeploy")(function* (input: DeployInput) {
    const db = yield* Db
    const finished = toDate(input.dateFinished)
    const [row] = yield* db
      .insert(deploys)
      .values({
        organizationId: input.organizationId,
        releaseId: input.releaseId,
        environment: input.environment,
        name: Option.getOrNull(input.name),
        url: Option.getOrNull(input.url),
        dateStarted: toNullableDate(input.dateStarted),
        dateFinished: finished,
      })
      .returning(deployColumns)
      .pipe(atDatabase)
    if (row === undefined) return yield* new CorruptError({ reason: "部署写入后读取为空" })
    if (input.projectIds.length > 0) {
      yield* db
        .insert(releaseProjectEnvironments)
        .values(
          input.projectIds.map((projectId) => ({
            releaseId: input.releaseId,
            projectId,
            environment: input.environment,
            firstSeen: finished,
            lastSeen: finished,
            lastDeployId: row.id,
          })),
        )
        .onConflictDoUpdate({
          target: [
            releaseProjectEnvironments.releaseId,
            releaseProjectEnvironments.projectId,
            releaseProjectEnvironments.environment,
          ],
          set: { lastDeployId: row.id },
        })
        .pipe(atDatabase)
    }
    return yield* decodeDeploy(row)
  }),

  deploysForRelease: Effect.fn("ReleaseStore.deploysForRelease")(function* (
    releaseId: ReleaseId,
    projectId: Option.Option<ProjectId>,
  ) {
    return yield* (yield* Db)
      .select(deployColumns)
      .from(deploys)
      .where(
        and(
          eq(deploys.releaseId, releaseId),
          whenSome(
            projectId,
            (value) =>
              sql`exists (select 1 from release_project_environments where release_project_environments.last_deploy_id = ${deploys.id} and release_project_environments.release_id = ${releaseId} and release_project_environments.project_id = ${value})`,
          ),
        ),
      )
      .orderBy(desc(deploys.dateFinished), desc(deploys.id))
      .pipe(atDatabase, Effect.flatMap(decodeDeploys))
  }),
}
