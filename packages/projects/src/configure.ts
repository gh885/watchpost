import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
  withCause,
} from "@watchpost/model"
import type { ProjectId } from "./model.ts"
import { Db } from "@watchpost/postgres"
import { eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"
import type { ProjectError } from "./project.ts"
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

const isProjectError = (cause: unknown): cause is ProjectError =>
  cause instanceof CorruptError ||
  cause instanceof DeniedError ||
  cause instanceof InvalidError ||
  cause instanceof NotFoundError ||
  cause instanceof UnavailableError

const unavailable = (cause: unknown) =>
  isProjectError(cause) ? cause : withCause(new UnavailableError(), cause)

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
