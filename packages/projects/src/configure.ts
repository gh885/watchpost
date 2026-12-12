import type { ProjectId } from "./model.ts"
import { Db } from "@watchpost/postgres"
import { eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"
import { ProjectError } from "./project.ts"
import { projects } from "./postgres/schema.ts"

export type ConfigureProjectInput = {
  readonly projectId: ProjectId
  readonly projectRoot: string | undefined
  readonly eventQuotaPerHour: number | undefined
}

export type ConfiguredProject = {
  readonly projectId: ProjectId
  readonly configRevision: number
}

const unavailable = (cause: unknown) =>
  cause instanceof ProjectError ? cause : new ProjectError({ code: "Unavailable", cause })

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  const db = yield* Db
  const rows = yield* db
    .update(projects)
    .set({
      projectRoot: input.projectRoot ?? null,
      eventQuotaPerHour: input.eventQuotaPerHour ?? null,
      configRevision: sql`${projects.configRevision} + 1`,
    })
    .where(eq(projects.id, input.projectId))
    .returning({ configRevision: projects.configRevision })
    .pipe(Effect.mapError(unavailable))
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some({ projectId: input.projectId, configRevision: row.configRevision })
})
