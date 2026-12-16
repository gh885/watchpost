import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
import { Database, Db, atDatabase, atDecode, type Queryable } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import {
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  ProjectSummarySchema,
  type OrganizationId,
  type ProjectId,
  type ProjectSlug,
  type TeamId,
} from "../index.ts"
import { projectKeys } from "../key/tables.ts"
import { ProjectStore, type ProjectError } from "../service.ts"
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

const descriptorSelection = {
  projectId: projects.id,
  organizationId: projects.organizationId,
  teamIds: teamIdsSelection,
}

const configSelection = {
  revision: projects.configRevision,
  projectRoot: projects.projectRoot,
  eventQuotaPerHour: projects.eventQuotaPerHour,
}

const decodeSummary = Schema.decodeEffect(ProjectSummarySchema)
const decodeSummaries = Schema.decodeEffect(Schema.Array(ProjectSummarySchema))
const decodeConfig = Schema.decodeEffect(ProjectConfigSchema)
const decodeDescriptor = Schema.decodeEffect(ProjectDescriptorSchema)

const projectSummaryQuery = (db: Queryable) =>
  db
    .select(summarySelection)
    .from(projects)
    .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))

const insertProjectGraph = (
  tx: Queryable,
  input: {
    readonly projectId: string
    readonly organizationId: OrganizationId
    readonly slug: ProjectSlug
    readonly teamIds: readonly TeamId[]
    readonly publicKey: string
    readonly platform?: string | null
    readonly projectRoot?: string | null
    readonly rejectDuplicateSlug?: boolean
  },
) =>
  Effect.gen(function* () {
    const insert = tx.insert(projects).values({
      id: input.projectId,
      organizationId: input.organizationId,
      slug: input.slug,
      platform: input.platform ?? null,
      projectRoot: input.projectRoot ?? null,
    })
    if (input.rejectDuplicateSlug === true) {
      const inserted = yield* insert.onConflictDoNothing().returning({ id: projects.id })
      if (inserted.length === 0)
        return yield* new InvalidError({ reason: `项目 slug 已存在: ${input.slug}` })
    } else {
      yield* insert
    }
    yield* tx
      .insert(projectTeams)
      .values(input.teamIds.map((teamId) => ({ projectId: input.projectId, teamId })))
    yield* tx.insert(projectKeys).values({ projectId: input.projectId, publicKey: input.publicKey })
    return yield* Effect.void
  })

export const projectStoreLayer = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db
    const database = yield* Database
    const random = yield* SecureRandom.SecureRandom

    const summaryOf = Effect.fn("ProjectStore.summaryOf")(function* (projectId: string) {
      const [row] = yield* projectSummaryQuery(db)
        .where(eq(projects.id, projectId))
        .groupBy(projects.id)
        .limit(1)
        .pipe(atDatabase)
      if (row === undefined) return yield* new CorruptError({ reason: "项目读取为空" })
      return yield* decodeSummary(row).pipe(atDecode)
    })

    return ProjectStore.of({
      list: Effect.fn("ProjectStore.list")(function* (organizationId) {
        const rows = yield* projectSummaryQuery(db)
          .where(and(eq(projects.organizationId, organizationId), eq(projects.enabled, true)))
          .groupBy(projects.id)
          .orderBy(projects.slug)
          .pipe(atDatabase)
        return yield* decodeSummaries(rows).pipe(atDecode)
      }),
      create: Effect.fn("ProjectStore.create")(function* (input) {
        if (input.teamIds.length === 0)
          return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
        const projectId = (yield* random.uuidV4()).replaceAll("-", "")
        const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
        yield* database.transaction(
          Effect.flatMap(Db, (tx) =>
            insertProjectGraph(tx, {
              projectId,
              organizationId: input.organizationId,
              slug: input.slug,
              teamIds: input.teamIds,
              publicKey,
              platform: Option.getOrNull(input.platform),
              rejectDuplicateSlug: true,
            }),
          ),
        )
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
              const patch: { slug?: ProjectSlug; platform?: string } = {}
              if (Option.isSome(input.slug)) patch.slug = input.slug.value
              if (Option.isSome(input.platform)) patch.platform = input.platform.value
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
          .pipe(atDatabase)
        return found ? Option.some(yield* summaryOf(projectId)) : Option.none()
      }),
      remove: Effect.fn("ProjectStore.remove")(function* (projectId) {
        const result = yield* db
          .update(projects)
          .set({ enabled: false })
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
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
        return yield* decodeConfig(row).pipe(atDecode)
      }),
      config: Effect.fn("ProjectStore.config")(function* (projectId) {
        const [row] = yield* db
          .select(configSelection)
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .limit(1)
          .pipe(atDatabase)
        return row === undefined
          ? Option.none()
          : Option.some(yield* decodeConfig(row).pipe(atDecode))
      }),
      get: Effect.fn("ProjectStore.get")(function* (projectId) {
        const [row] = yield* db
          .select(descriptorSelection)
          .from(projects)
          .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))
          .where(and(eq(projects.id, projectId), eq(projects.enabled, true)))
          .groupBy(projects.id)
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeDescriptor(row).pipe(atDecode)
      }),
    })
  }),
)

export type ProvisionProjectInput = {
  readonly projectId: ProjectId
  readonly organizationId: OrganizationId
  readonly slug: ProjectSlug
  readonly teamIds: readonly TeamId[]
  readonly projectRoot: Option.Option<string>
}

export type ProvisionError = InvalidError | UnavailableError

export type ProvisionedProject = {
  readonly projectId: ProjectId
  readonly publicKey: string
}

export const provisionProject = Effect.fn("projects.provision")(function* (
  input: ProvisionProjectInput,
): Effect.fn.Return<ProvisionedProject, ProvisionError, Database | Db | SecureRandom.SecureRandom> {
  if (input.teamIds.length === 0)
    return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
  const databaseLayer = yield* Database
  const random = yield* SecureRandom.SecureRandom
  const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
  yield* databaseLayer.transaction(
    Effect.flatMap(Db, (tx) =>
      insertProjectGraph(tx, {
        projectId: input.projectId,
        organizationId: input.organizationId,
        slug: input.slug,
        teamIds: input.teamIds,
        publicKey,
        projectRoot: Option.getOrNull(input.projectRoot),
      }),
    ),
  )
  return { projectId: input.projectId, publicKey }
})

export type ConfigureProjectInput = {
  readonly projectId: ProjectId
  readonly projectRoot: Option.Option<string>
  readonly eventQuotaPerHour: Option.Option<number>
}

export type ConfiguredProject = {
  readonly projectId: ProjectId
  readonly configRevision: number
}

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  const [row] = yield* (yield* Db)
    .update(projects)
    .set({
      projectRoot: Option.getOrNull(input.projectRoot),
      eventQuotaPerHour: Option.getOrNull(input.eventQuotaPerHour),
      configRevision: sql`${projects.configRevision} + 1`,
    })
    .where(eq(projects.id, input.projectId))
    .returning({ configRevision: projects.configRevision })
    .pipe(atDatabase)
  return row === undefined
    ? Option.none()
    : Option.some({ projectId: input.projectId, configRevision: row.configRevision })
})
