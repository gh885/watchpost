import { ProjectIdSchema } from "@watchpost/interfaces"
import { Db } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import {
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  ProjectError,
  ProjectStore,
  ProjectSummarySchema,
} from "../project.ts"
import { projectKeys, projectTeams, projects } from "./schema.ts"

const unavailable = (cause: unknown) => new ProjectError({ code: "Unavailable", cause })
const denied = () => new ProjectError({ code: "Denied", cause: undefined })
const missing = () => new ProjectError({ code: "NotFound", cause: undefined })

export const postgres = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db
    const decode = Schema.decodeUnknownEffect(ProjectConfigSchema)
    const decodeDescriptor = Schema.decodeUnknownEffect(ProjectDescriptorSchema)

    return ProjectStore.of({
      list: Effect.fn("ProjectStore.list")(function* (organizationId) {
        const rows = yield* db
          .select({
            projectId: projects.id,
            organizationId: projects.organizationId,
            slug: projects.slug,
            platform: projects.platform,
            teamId: projectTeams.teamId,
          })
          .from(projects)
          .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
          .where(and(eq(projects.organizationId, organizationId), eq(projects.enabled, true)))
          .orderBy(projects.slug, projectTeams.teamId)
          .pipe(Effect.mapError(unavailable))
        const summaries = new Map<
          string,
          {
            projectId: string
            organizationId: string
            slug: string
            platform: Option.Option<string>
            teamIds: string[]
          }
        >()
        for (const row of rows) {
          const summary = summaries.get(row.projectId) ?? {
            projectId: row.projectId,
            organizationId: row.organizationId,
            slug: row.slug,
            platform: Option.fromNullOr(row.platform),
            teamIds: [],
          }
          if (row.teamId !== null) summary.teamIds.push(row.teamId)
          summaries.set(row.projectId, summary)
        }
        return yield* Schema.decodeEffect(Schema.Array(ProjectSummarySchema))(
          [...summaries.values()].map((summary) =>
            Object.assign(summary, { platform: Option.getOrNull(summary.platform) }),
          ),
        ).pipe(Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })))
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
        return yield* decode({
          revision: row.revision,
          projectRoot: row.projectRoot,
        }).pipe(Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })))
      }),
      get: Effect.fn("ProjectStore.get")(function* (projectId) {
        const projectIdValue = yield* Schema.decodeEffect(ProjectIdSchema)(projectId).pipe(
          Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })),
        )
        const rows = yield* db
          .select({ organizationId: projects.organizationId })
          .from(projects)
          .where(and(eq(projects.id, projectIdValue), eq(projects.enabled, true)))
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* missing()
        const teams = yield* db
          .select({ teamId: projectTeams.teamId })
          .from(projectTeams)
          .where(eq(projectTeams.projectId, projectIdValue))
          .pipe(Effect.mapError(unavailable))
        return yield* decodeDescriptor({
          projectId: projectIdValue,
          organizationId: row.organizationId,
          teamIds: teams.map((team) => team.teamId),
        }).pipe(Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })))
      }),
    })
  }),
)
