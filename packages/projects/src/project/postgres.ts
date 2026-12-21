import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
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

import {
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  ProjectSummarySchema,
  type OrganizationId,
  type ProjectId,
  type Slug,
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

const configSelection = {
  revision: projects.configRevision,
  projectRoot: projects.projectRoot,
  eventQuotaPerHour: projects.eventQuotaPerHour,
  transactionQuotaPerHour: projects.transactionQuotaPerHour,
}

const decodeSummary = decodeRow(ProjectSummarySchema)
const decodeSummaries = decodeRows(ProjectSummarySchema)
const decodeConfig = decodeRow(ProjectConfigSchema)
const decodeConfigFirst = decodeFirst(ProjectConfigSchema)
const decodeDescriptor = decodeRow(ProjectDescriptorSchema)

const enabledProject = (projectId: string) =>
  and(eq(projects.id, projectId), eq(projects.enabled, true))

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
    readonly slug: Slug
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
      if (inserted.length === 0) {
        return yield* new InvalidError({ reason: `项目 slug 已存在: ${input.slug}` })
      }
    } else {
      yield* insert
    }
    yield* tx
      .insert(projectTeams)
      .values(input.teamIds.map((teamId) => ({ projectId: input.projectId, teamId })))
    yield* tx.insert(projectKeys).values({ projectId: input.projectId, publicKey: input.publicKey })
    return undefined
  })

const projectConfigPatch = (input: {
  readonly projectRoot: Option.Option<Option.Option<string>>
  readonly eventQuotaPerHour: Option.Option<Option.Option<number>>
  readonly transactionQuotaPerHour: Option.Option<Option.Option<number>>
}) => ({
  ...(Option.isSome(input.projectRoot)
    ? { projectRoot: Option.getOrNull(input.projectRoot.value) }
    : {}),
  ...(Option.isSome(input.eventQuotaPerHour)
    ? { eventQuotaPerHour: Option.getOrNull(input.eventQuotaPerHour.value) }
    : {}),
  ...(Option.isSome(input.transactionQuotaPerHour)
    ? { transactionQuotaPerHour: Option.getOrNull(input.transactionQuotaPerHour.value) }
    : {}),
  configRevision: sql`${projects.configRevision} + 1`,
})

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
              platform: Option.getOrNull(input.platform),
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

export type ProvisionProjectInput = {
  readonly projectId: ProjectId
  readonly organizationId: OrganizationId
  readonly slug: Slug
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
  if (input.teamIds.length === 0) {
    return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
  }
  const database = yield* Database
  const random = yield* SecureRandom.SecureRandom
  const publicKey = Hex.encode(yield* random.randomBytes(16))
  yield* database.transaction(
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
  readonly projectRoot: Option.Option<Option.Option<string>>
  readonly eventQuotaPerHour: Option.Option<Option.Option<number>>
  readonly transactionQuotaPerHour: Option.Option<Option.Option<number>>
}

export type ConfiguredProject = {
  readonly projectId: ProjectId
  readonly configRevision: number
}

const requirePositiveQuota = (value: Option.Option<Option.Option<number>>, label: string) =>
  Option.isSome(value) && Option.isSome(value.value) && value.value.value <= 0
    ? Effect.fail(new InvalidError({ reason: `${label} 必须为正整数` }))
    : Effect.void

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  if (
    Option.isNone(input.projectRoot) &&
    Option.isNone(input.eventQuotaPerHour) &&
    Option.isNone(input.transactionQuotaPerHour)
  ) {
    return yield* new InvalidError({ reason: "至少需要修改一项配置" })
  }
  yield* requirePositiveQuota(input.eventQuotaPerHour, "eventQuotaPerHour")
  yield* requirePositiveQuota(input.transactionQuotaPerHour, "transactionQuotaPerHour")
  const [row] = yield* (yield* Db)
    .update(projects)
    .set(projectConfigPatch(input))
    .where(enabledProject(input.projectId))
    .returning({ configRevision: projects.configRevision })
    .pipe(atDatabase)
  return row === undefined
    ? Option.none()
    : Option.some({ projectId: input.projectId, configRevision: row.configRevision })
})
