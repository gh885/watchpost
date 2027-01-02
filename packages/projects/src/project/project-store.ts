import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  decodeFirst,
  decodeRow,
  decodeRows,
  type Queryable,
} from "@watchpost/postgres"
import type { OrganizationId, ProjectId } from "@watchpost/wire"
import { and, eq, sql } from "drizzle-orm"
import { Context, Effect, Option, Layer, Struct } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { projectKeys } from "../key/schema.ts"
import {
  type CreateProjectInput,
  type InboundFiltersPatch,
  type ProjectConfig,
  type ProjectDescriptor,
  type ProjectSummary,
  INBOUND_FILTER_COLUMNS,
  INBOUND_FILTER_KEYS,
  ProjectConfigSchema,
  ProjectDescriptorSchema,
  ProjectSummarySchema,
} from "./model.ts"
import { enabledProject, insertProjectGraph, projectConfigPatch } from "./mutations.ts"
import type { ConfigPatch } from "./patch.ts"
import { projectTeams, projects } from "./schema.ts"

export type UpdateProjectInput = Pick<CreateProjectInput, "platform"> & {
  readonly [K in "slug" | "teamIds"]: Option.Option<CreateProjectInput[K]>
}

export type UpdateProjectConfigInput = {
  readonly projectRoot: ConfigPatch<string>
  readonly eventQuotaPerHour: ConfigPatch<number>
  readonly transactionQuotaPerHour: ConfigPatch<number>
  readonly allowedDomains: Option.Option<readonly string[]>
  readonly filters: Option.Option<InboundFiltersPatch>
}

export type ProjectKeyError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type ProjectError = ProjectKeyError | DeniedError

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
  filters: Object.fromEntries(
    INBOUND_FILTER_KEYS.map((key) => [key, projects[INBOUND_FILTER_COLUMNS[key]]]),
  ),
}

const descriptorSelection = {
  projectId: projects.id,
  organizationId: projects.organizationId,
  slug: projects.slug,
  teamIds: teamIdsSelection,
}

const decodeSummary = decodeRow(ProjectSummarySchema)
const decodeSummaries = decodeRows(ProjectSummarySchema)
const decodeConfig = decodeRow(ProjectConfigSchema)
const decodeConfigFirst = decodeFirst(ProjectConfigSchema)
const decodeDescriptor = decodeRow(ProjectDescriptorSchema)
const decodeRemoved = decodeFirst(ProjectDescriptorSchema.mapFields(Struct.pick(["slug"])))

const projectSummaryQuery = (db: Queryable) =>
  db
    .select(summarySelection)
    .from(projects)
    .leftJoin(projectTeams, eq(projectTeams.projectId, projects.id))

const summaryOf = Effect.fn("ProjectStore.summaryOf")(function* (db: Queryable, projectId: string) {
  const [row] = yield* projectSummaryQuery(db)
    .where(eq(projects.id, projectId))
    .groupBy(projects.id)
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return yield* new CorruptError({ reason: "项目读取为空" })
  return yield* decodeSummary(row)
})

/** @effect-expect-leaking Db */
export class ProjectStore extends Context.Service<
  ProjectStore,
  {
    readonly authorize: (
      projectId: ProjectId,
      key: string,
    ) => Effect.Effect<ProjectConfig, ProjectError, Db>
    readonly config: (
      projectId: ProjectId,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError, Db>
    readonly updateConfig: (
      projectId: ProjectId,
      input: UpdateProjectConfigInput,
    ) => Effect.Effect<Option.Option<ProjectConfig>, ProjectError, Db>
    readonly get: (projectId: ProjectId) => Effect.Effect<ProjectDescriptor, ProjectError, Db>
    readonly list: (
      organizationId: OrganizationId,
    ) => Effect.Effect<readonly ProjectSummary[], ProjectError, Db>
    readonly create: (
      input: CreateProjectInput,
    ) => Effect.Effect<ProjectSummary, ProjectError, TxDb>
    readonly update: (
      projectId: ProjectId,
      input: UpdateProjectInput,
    ) => Effect.Effect<Option.Option<ProjectSummary>, ProjectError, TxDb>
    readonly remove: (
      projectId: ProjectId,
    ) => Effect.Effect<Option.Option<Pick<ProjectDescriptor, "slug">>, ProjectError, TxDb>
  }
>()("watchpost/projects/ProjectStore") {
  static readonly layer = Layer.effect(
    ProjectStore,
    Effect.gen(function* () {
      const random = yield* SecureRandom.SecureRandom
      const nextHex = () => Effect.map(random.randomBytes(16), Hex.encode)

      return ProjectStore.of({
        list: Effect.fn("ProjectStore.list")(function* (organizationId) {
          const db = yield* Db
          return yield* projectSummaryQuery(db)
            .where(and(eq(projects.organizationId, organizationId), eq(projects.enabled, true)))
            .groupBy(projects.id)
            .orderBy(projects.slug)
            .pipe(atDatabase, Effect.flatMap(decodeSummaries))
        }),
        create: Effect.fn("ProjectStore.create")(function* (input) {
          const db = yield* TxDb
          const projectId = yield* nextHex()
          const publicKey = yield* nextHex()
          yield* insertProjectGraph(db, {
            projectId,
            organizationId: input.organizationId,
            slug: input.slug,
            teamIds: input.teamIds,
            publicKey,
            platform: input.platform,
            projectRoot: Option.none(),
            rejectDuplicateSlug: true,
          })
          return yield* summaryOf(db, projectId)
        }),
        update: Effect.fn("ProjectStore.update")(function* (projectId, input) {
          const tx = yield* TxDb
          const [existing] = yield* tx
            .select({ id: projects.id, organizationId: projects.organizationId })
            .from(projects)
            .where(enabledProject(projectId))
            .limit(1)
            .pipe(atDatabase)
          if (existing === undefined) return Option.none()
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
              .pipe(atDatabase)
            if (conflict.length > 0) {
              return yield* new InvalidError({ reason: `项目 slug 已存在: ${input.slug.value}` })
            }
          }
          if (Option.isSome(input.slug) || Option.isSome(input.platform)) {
            yield* tx
              .update(projects)
              .set({
                slug: Option.getOrUndefined(input.slug),
                platform: Option.getOrUndefined(input.platform),
              })
              .where(eq(projects.id, projectId))
              .pipe(atDatabase)
          }
          if (Option.isSome(input.teamIds)) {
            yield* tx
              .delete(projectTeams)
              .where(eq(projectTeams.projectId, projectId))
              .pipe(atDatabase)
            yield* tx
              .insert(projectTeams)
              .values(input.teamIds.value.map((teamId) => ({ projectId, teamId })))
              .pipe(atDatabase)
          }
          const summary = yield* summaryOf(tx, projectId)
          return Option.some(summary)
        }),
        remove: Effect.fn("ProjectStore.remove")(function* (projectId) {
          const db = yield* TxDb
          return yield* db
            .update(projects)
            .set({ enabled: false })
            .where(enabledProject(projectId))
            .returning({ slug: projects.slug })
            .pipe(atDatabase, Effect.flatMap(decodeRemoved))
        }),
        authorize: Effect.fn("ProjectStore.authorize")(function* (projectId, key) {
          if (key === "") return yield* new DeniedError()
          const db = yield* Db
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
          const db = yield* Db
          return yield* db
            .select(configSelection)
            .from(projects)
            .where(enabledProject(projectId))
            .limit(1)
            .pipe(atDatabase, Effect.flatMap(decodeConfigFirst))
        }),
        updateConfig: Effect.fn("ProjectStore.updateConfig")(function* (projectId, input) {
          const db = yield* Db
          const [row] = yield* db
            .update(projects)
            .set(projectConfigPatch(input))
            .where(enabledProject(projectId))
            .returning(configSelection)
            .pipe(atDatabase)
          if (row === undefined) return Option.none()
          return yield* Effect.asSome(decodeConfig(row))
        }),
        get: Effect.fn("ProjectStore.get")(function* (projectId) {
          const db = yield* Db
          const [row] = yield* db
            .select(descriptorSelection)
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
}
