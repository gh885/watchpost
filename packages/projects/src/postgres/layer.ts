import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
  withCause,
} from "@watchpost/model"
import { Database, Db } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import {
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  type ProjectError,
  ProjectStore,
  ProjectSummarySchema,
} from "../project.ts"
import { projectKeys, projectTeams, projects } from "./schema.ts"

const isProjectError = (cause: unknown): cause is ProjectError =>
  cause instanceof CorruptError ||
  cause instanceof DeniedError ||
  cause instanceof InvalidError ||
  cause instanceof NotFoundError ||
  cause instanceof UnavailableError

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)
const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)
const denied = () => new DeniedError()
const missing = () => new NotFoundError()
const invalid = (reason: string) => withCause(new InvalidError(), new Error(reason))

const teamIdsSelection = sql<
  string[]
>`coalesce(array_agg(${projectTeams.teamId} order by ${projectTeams.teamId}) filter (where ${projectTeams.teamId} is not null), '{}')`

const summarySelection = {
  projectId: projects.id,
  organizationId: projects.organizationId,
  slug: projects.slug,
  platform: projects.platform,
  teamIds: teamIdsSelection,
}

const listSelection = {
  projectId: projects.id,
  organizationId: projects.organizationId,
  slug: projects.slug,
  platform: projects.platform,
  teamIds: teamIdsSelection,
}

const decodeSummaries = Schema.decodeEffect(Schema.Array(ProjectSummarySchema))

export const postgres = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db
    const database = yield* Database
    const random = yield* SecureRandom.SecureRandom

    const summaryOf = Effect.fn("ProjectStore.summaryOf")(function* (projectId: string) {
      const rows = yield* db
        .select(summarySelection)
        .from(projects)
        .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
        .where(eq(projects.id, projectId))
        .groupBy(projects.id)
        .limit(1)
        .pipe(Effect.mapError(unavailable))
      const summaries = yield* decodeSummaries(rows).pipe(Effect.mapError(corrupt))
      const summary = summaries[0]
      if (summary === undefined) return yield* corrupt("项目读取为空")
      return summary
    })

    return ProjectStore.of({
      list: Effect.fn("ProjectStore.list")(function* (organizationId) {
        const rows = yield* db
          .select(listSelection)
          .from(projects)
          .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
          .where(and(eq(projects.organizationId, organizationId), eq(projects.enabled, true)))
          .groupBy(projects.id)
          .orderBy(projects.slug)
          .pipe(Effect.mapError(unavailable))
        return yield* decodeSummaries(rows).pipe(Effect.mapError(corrupt))
      }),
      create: Effect.fn("ProjectStore.create")(function* (input) {
        if (input.teamIds.length === 0) return yield* invalid("项目必须至少属于一个 team")
        const projectId = (yield* random.uuidV4()).replaceAll("-", "")
        const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
        yield* database
          .transaction(
            Effect.gen(function* () {
              const tx = yield* Db
              const inserted = yield* tx
                .insert(projects)
                .values({
                  id: projectId,
                  organizationId: input.organizationId,
                  slug: input.slug,
                  platform: Option.getOrNull(input.platform),
                })
                .onConflictDoNothing()
                .returning({ id: projects.id })
              if (inserted.length === 0) return yield* invalid(`项目 slug 已存在: ${input.slug}`)
              yield* tx
                .insert(projectTeams)
                .values(input.teamIds.map((teamId) => ({ projectId, teamId })))
              yield* tx.insert(projectKeys).values({ projectId, publicKey })
              return true
            }),
          )
          .pipe(Effect.mapError((cause) => (isProjectError(cause) ? cause : unavailable(cause))))
        return yield* summaryOf(projectId)
      }),
      update: Effect.fn("ProjectStore.update")(function* (projectId, input) {
        const found = yield* database
          .transaction(
            Effect.gen(function* () {
              const tx = yield* Db
              const existing = yield* tx
                .select({ id: projects.id })
                .from(projects)
                .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
                .limit(1)
              if (existing.length === 0) return false
              if (Option.isSome(input.slug)) {
                yield* tx
                  .update(projects)
                  .set({ slug: input.slug.value })
                  .where(eq(projects.id, projectId))
              }
              if (Option.isSome(input.platform)) {
                yield* tx
                  .update(projects)
                  .set({ platform: input.platform.value })
                  .where(eq(projects.id, projectId))
              }
              if (Option.isSome(input.teamIds)) {
                yield* tx.delete(projectTeams).where(eq(projectTeams.projectId, projectId))
                yield* tx
                  .insert(projectTeams)
                  .values(input.teamIds.value.map((teamId) => ({ projectId, teamId })))
              }
              return true
            }),
          )
          .pipe(Effect.mapError(unavailable))
        if (!found) return Option.none()
        return Option.some(yield* summaryOf(projectId))
      }),
      remove: Effect.fn("ProjectStore.remove")(function* (projectId) {
        const rows = yield* db
          .update(projects)
          .set({ enabled: false })
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .returning({ id: projects.id })
          .pipe(Effect.mapError(unavailable))
        return rows.length > 0
      }),
      authorize: Effect.fn("ProjectStore.authorize")(function* (projectId, key) {
        if (key === "") return yield* denied()
        const rows = yield* db
          .select({
            revision: projects.configRevision,
            projectRoot: projects.projectRoot,
            eventQuotaPerHour: projects.eventQuotaPerHour,
          })
          .from(projectKeys)
          .innerJoin(projects, eq(projects.id, projectKeys.projectId))
          .where(
            and(
              eq(projectKeys.publicKey, key),
              eq(projectKeys.projectId, projectId),
              eq(projectKeys.enabled, true),
              eq(projects.enabled, true),
            ),
          )
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* denied()
        return yield* Schema.decodeEffect(ProjectConfigSchema)(row).pipe(Effect.mapError(corrupt))
      }),
      config: Effect.fn("ProjectStore.config")(function* (projectId) {
        const rows = yield* db
          .select({
            revision: projects.configRevision,
            projectRoot: projects.projectRoot,
            eventQuotaPerHour: projects.eventQuotaPerHour,
          })
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return Option.none()
        const decoded = yield* Schema.decodeEffect(ProjectConfigSchema)(row).pipe(
          Effect.mapError(corrupt),
        )
        return Option.some(decoded)
      }),
      get: Effect.fn("ProjectStore.get")(function* (projectId) {
        const rows = yield* db
          .select({
            projectId: projects.id,
            organizationId: projects.organizationId,
            teamIds: teamIdsSelection,
          })
          .from(projects)
          .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .groupBy(projects.id)
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* missing()
        return yield* Schema.decodeEffect(ProjectDescriptorSchema)(row).pipe(
          Effect.mapError(corrupt),
        )
      }),
    })
  }),
)
