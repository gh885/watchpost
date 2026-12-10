import { Db } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"
import {
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  ProjectError,
  ProjectStore,
  ProjectSummarySchema,
} from "../project.ts"
import { projectKeys, projectTeams, projects } from "./schema.ts"

const unavailable = (cause: unknown) => new ProjectError({ code: "Unavailable", cause })
const corrupt = (cause: unknown) => new ProjectError({ code: "Corrupt", cause })
const denied = () => new ProjectError({ code: "Denied", cause: undefined })
const missing = () => new ProjectError({ code: "NotFound", cause: undefined })

const listSelection = {
  projectId: projects.id,
  organizationId: projects.organizationId,
  slug: projects.slug,
  platform: projects.platform,
  teamIds: sql<
    string[]
  >`coalesce(array_agg(${projectTeams.teamId} order by ${projectTeams.teamId}) filter (where ${projectTeams.teamId} is not null), '{}')`,
}

export const postgres = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db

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
        return yield* Schema.decodeEffect(Schema.Array(ProjectSummarySchema))(rows).pipe(
          Effect.mapError(corrupt),
        )
      }),
      authorize: Effect.fn("ProjectStore.authorize")(function* (projectId, key) {
        if (key === "") return yield* denied()
        const rows = yield* db
          .select({ revision: projects.configRevision, projectRoot: projects.projectRoot })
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
      get: Effect.fn("ProjectStore.get")(function* (projectId) {
        const rows = yield* db
          .select({ organizationId: projects.organizationId })
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* missing()
        const teams = yield* db
          .select({ teamId: projectTeams.teamId })
          .from(projectTeams)
          .where(eq(projectTeams.projectId, projectId))
          .pipe(Effect.mapError(unavailable))
        return yield* Schema.decodeEffect(ProjectDescriptorSchema)({
          projectId,
          organizationId: row.organizationId,
          teamIds: teams.map((team) => team.teamId),
        }).pipe(Effect.mapError(corrupt))
      }),
    })
  }),
)
