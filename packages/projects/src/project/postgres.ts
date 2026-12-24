import { CorruptError, DeniedError, InvalidError, NotFoundError } from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  decodeFirst,
  decodeRow,
  decodeRows,
  type Queryable,
} from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { projectKeys } from "../key/tables.ts"
import { ProjectConfigSchema, ProjectDescriptorSchema, ProjectSummarySchema } from "./model.ts"
import { enabledProject, insertProjectGraph, projectConfigPatch } from "./mutations.ts"
import { ProjectStore } from "./service.ts"
import { projectTeams, projects } from "./tables.ts"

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

const configSelection = {
  revision: projects.configRevision,
  projectRoot: projects.projectRoot,
  eventQuotaPerHour: projects.eventQuotaPerHour,
  transactionQuotaPerHour: projects.transactionQuotaPerHour,
  allowedDomains: projects.allowedDomains,
  filters: {
    localhost: projects.filterLocalhost,
    browserExtensions: projects.filterBrowserExtensions,
    webCrawlers: projects.filterWebCrawlers,
    errorMessages: projects.filteredErrorMessages,
    releases: projects.filteredReleases,
    clientIps: projects.filteredIps,
    ignoreTransactions: projects.filteredTransactions,
  },
}

const decodeSummary = decodeRow(ProjectSummarySchema)
const decodeSummaries = decodeRows(ProjectSummarySchema)
const decodeConfig = decodeRow(ProjectConfigSchema)
const decodeConfigFirst = decodeFirst(ProjectConfigSchema)
const decodeDescriptor = decodeRow(ProjectDescriptorSchema)

const projectSummaryQuery = (db: Queryable) =>
  db
    .select(summarySelection)
    .from(projects)
    .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))

export const projectStoreLayer = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db
    const database = yield* Database
    const random = yield* SecureRandom.SecureRandom
    const nextHex = () => Effect.map(random.randomBytes(16), Hex.encode)

    const summaryOf = Effect.fn("ProjectStore.summaryOf")(function* (projectId: string) {
      const [row] = yield* projectSummaryQuery(db)
        .where(eq(projects.id, projectId))
        .groupBy(projects.id)
        .limit(1)
        .pipe(atDatabase)
      if (row === undefined) return yield* new CorruptError({ reason: "项目读取为空" })
      return yield* decodeSummary(row)
    })

    return ProjectStore.of({
      list: Effect.fn("ProjectStore.list")(function* (organizationId) {
        return yield* projectSummaryQuery(db)
          .where(and(eq(projects.organizationId, organizationId), eq(projects.enabled, true)))
          .groupBy(projects.id)
          .orderBy(projects.slug)
          .pipe(atDatabase, Effect.flatMap(decodeSummaries))
      }),
      create: Effect.fn("ProjectStore.create")(function* (input) {
        if (input.teamIds.length === 0) {
          return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
        }
        const projectId = yield* nextHex()
        const publicKey = yield* nextHex()
        yield* database.transaction(
          Effect.flatMap(Db, (tx) =>
            insertProjectGraph(tx, {
              projectId,
              organizationId: input.organizationId,
              slug: input.slug,
              teamIds: input.teamIds,
              publicKey,
              platform: input.platform,
              projectRoot: Option.none(),
              rejectDuplicateSlug: true,
            }),
          ),
        )
        return yield* summaryOf(projectId)
      }),
      update: Effect.fn("ProjectStore.update")(function* (projectId, input) {
        const found = yield* database.transaction(
          Effect.gen(function* () {
            const tx = yield* Db
            const [existing] = yield* tx
              .select({ id: projects.id, organizationId: projects.organizationId })
              .from(projects)
              .where(enabledProject(projectId))
              .limit(1)
            if (existing === undefined) return false
            if (Option.isSome(input.slug)) {
              const conflict = yield* tx
                .select({ id: projects.id })
                .from(projects)
                .where(
                  and(
                    eq(projects.organizationId, existing.organizationId),
                    eq(projects.slug, input.slug.value),
                    eq(projects.enabled, true),
                    sql`${projects.id} <> ${projectId}`,
                  ),
                )
                .limit(1)
              if (conflict.length > 0) {
                return yield* new InvalidError({ reason: `项目 slug 已存在: ${input.slug.value}` })
              }
            }
            const patch = {
              ...(Option.isSome(input.slug) ? { slug: input.slug.value } : {}),
              ...(Option.isSome(input.platform) ? { platform: input.platform.value } : {}),
            }
            if (Object.keys(patch).length > 0) {
              yield* tx.update(projects).set(patch).where(eq(projects.id, projectId))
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
        return found ? Option.some(yield* summaryOf(projectId)) : Option.none()
      }),
      remove: Effect.fn("ProjectStore.remove")(function* (projectId) {
        const result = yield* db
          .update(projects)
          .set({ enabled: false })
          .where(enabledProject(projectId))
          .pipe(atDatabase)
        return (result.rowCount ?? 0) > 0
      }),
      authorize: Effect.fn("ProjectStore.authorize")(function* (projectId, key) {
        if (key === "") return yield* new DeniedError()
        const [row] = yield* db
          .select(configSelection)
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
          .pipe(atDatabase)
        if (row === undefined) return yield* new DeniedError()
        return yield* decodeConfig(row)
      }),
      config: Effect.fn("ProjectStore.config")(function* (projectId) {
        return yield* db
          .select(configSelection)
          .from(projects)
          .where(enabledProject(projectId))
          .limit(1)
          .pipe(atDatabase, Effect.flatMap(decodeConfigFirst))
      }),
      updateConfig: Effect.fn("ProjectStore.updateConfig")(function* (projectId, input) {
        const [row] = yield* db
          .update(projects)
          .set(projectConfigPatch(input))
          .where(enabledProject(projectId))
          .returning(configSelection)
          .pipe(atDatabase)
        return row === undefined ? Option.none() : Option.some(yield* decodeConfig(row))
      }),
      get: Effect.fn("ProjectStore.get")(function* (projectId) {
        const [row] = yield* db
          .select({
            projectId: projects.id,
            organizationId: projects.organizationId,
            teamIds: teamIdsSelection,
          })
          .from(projects)
          .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
          .where(enabledProject(projectId))
          .groupBy(projects.id)
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeDescriptor(row)
      }),
    })
  }),
)
