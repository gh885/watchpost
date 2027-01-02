import { CorruptError, NotFoundError } from "@watchpost/failure"
import { Db, TxDb, atDatabase, toDate, toNullableDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq, exists, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { ReleaseId } from "./model.ts"
import { decodeDeploy, decodeDeploys, deployColumns, lockReleaseById } from "./projections.ts"
import type { DeployInput } from "./release-store.ts"
import { deploys, releaseProjectEnvironments } from "./schema.ts"

export const deployOps = {
  createDeploy: Effect.fn("ReleaseStore.createDeploy")(function* (input: DeployInput) {
    const db = yield* TxDb
    const release = yield* lockReleaseById(input.releaseId)
    if (release.organizationId !== input.organizationId)
      return yield* new NotFoundError({ detail: "Release 不存在" })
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
          setWhere: sql`not exists (select 1 from ${deploys}
            where ${deploys.id} = ${releaseProjectEnvironments.lastDeployId}
              and (${deploys.dateFinished}, ${deploys.id}) >= (${finished}, ${row.id}::uuid))`,
        })
        .pipe(atDatabase)
    }
    return yield* decodeDeploy(row)
  }),

  deploysForRelease: Effect.fn("ReleaseStore.deploysForRelease")(function* (
    releaseId: ReleaseId,
    projectId: Option.Option<ProjectId>,
  ) {
    const db = yield* Db
    return yield* db
      .select(deployColumns)
      .from(deploys)
      .where(
        and(
          eq(deploys.releaseId, releaseId),
          whenSome(projectId, (value) =>
            exists(
              db
                .select({ value: sql`1` })
                .from(releaseProjectEnvironments)
                .where(
                  and(
                    eq(releaseProjectEnvironments.lastDeployId, deploys.id),
                    eq(releaseProjectEnvironments.releaseId, releaseId),
                    eq(releaseProjectEnvironments.projectId, value),
                  ),
                ),
            ),
          ),
        ),
      )
      .orderBy(desc(deploys.dateFinished), desc(deploys.id))
      .pipe(atDatabase, Effect.flatMap(decodeDeploys))
  }),
}
