import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/model"
import type { ProjectId } from "./model.ts"
import { Db, toUnavailable } from "@watchpost/postgres"
import { eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"
import type { ProjectError } from "./project.ts"
import { projects } from "./postgres/schema.ts"

export type ConfigureProjectInput = {
  readonly projectId: ProjectId
  readonly projectRoot: Option.Option<string>
  readonly eventQuotaPerHour: Option.Option<number>
}

export type ConfiguredProject = {
  readonly projectId: ProjectId
  readonly configRevision: number
}

const isProjectError = (cause: unknown): cause is ProjectError =>
  cause instanceof CorruptError ||
  cause instanceof DeniedError ||
  cause instanceof InvalidError ||
  cause instanceof NotFoundError ||
  cause instanceof UnavailableError

const toProjectError = (cause: unknown) => (isProjectError(cause) ? cause : toUnavailable(cause))

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  const db = yield* Db
  const rows = yield* db
    .update(projects)
    .set({
      projectRoot: Option.getOrNull(input.projectRoot),
      eventQuotaPerHour: Option.getOrNull(input.eventQuotaPerHour),
      configRevision: sql`${projects.configRevision} + 1`,
    })
    .where(eq(projects.id, input.projectId))
    .returning({ configRevision: projects.configRevision })
    .pipe(Effect.mapError(toProjectError))
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some({ projectId: input.projectId, configRevision: row.configRevision })
})
