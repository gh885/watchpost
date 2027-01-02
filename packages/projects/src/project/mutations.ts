import { InvalidError } from "@watchpost/failure"
import { atDatabase, whenSome, type Queryable } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { projectKeys } from "../key/schema.ts"
import {
  INBOUND_FILTER_BOOLEAN_KEYS,
  INBOUND_FILTER_COLUMNS,
  INBOUND_FILTER_PATTERN_KEYS,
  type CreateProjectInput,
  type InboundFiltersPatch,
  type ProjectConfig,
} from "./model.ts"
import type { ConfigPatch } from "./patch.ts"
import type { UpdateProjectConfigInput } from "./project-store.ts"
import { projectTeams, projects } from "./schema.ts"

export const enabledProject = (projectId: string) =>
  and(eq(projects.id, projectId), eq(projects.enabled, true))

export const insertProjectGraph = (
  tx: Queryable,
  input: CreateProjectInput &
    Pick<ProjectConfig, "projectRoot"> & {
      readonly projectId: string
      readonly publicKey: string
      readonly rejectDuplicateSlug?: boolean
    },
) =>
  Effect.gen(function* () {
    if (input.teamIds.length === 0) {
      return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
    }
    const insert = tx.insert(projects).values({
      id: input.projectId,
      organizationId: input.organizationId,
      slug: input.slug,
      platform: Option.getOrNull(input.platform),
      projectRoot: Option.getOrNull(input.projectRoot),
    })
    if (input.rejectDuplicateSlug === true) {
      const inserted = yield* insert
        .onConflictDoNothing()
        .returning({ id: projects.id })
        .pipe(atDatabase)
      if (inserted.length === 0) {
        return yield* new InvalidError({ reason: `项目 slug 已存在: ${input.slug}` })
      }
    } else {
      yield* insert.pipe(atDatabase)
    }
    yield* tx
      .insert(projectTeams)
      .values(input.teamIds.map((teamId) => ({ projectId: input.projectId, teamId })))
      .pipe(atDatabase)
    yield* tx
      .insert(projectKeys)
      .values({ projectId: input.projectId, publicKey: input.publicKey })
      .pipe(atDatabase)
    return undefined
  })

const cleanPatterns = (patterns: readonly string[]): string[] =>
  patterns.map((pattern) => pattern.trim()).filter((pattern) => pattern !== "")

type FiltersPatch = {
  [
    K in (typeof INBOUND_FILTER_BOOLEAN_KEYS)[number] as (typeof INBOUND_FILTER_COLUMNS)[K]
  ]?: boolean
} & {
  [
    K in (typeof INBOUND_FILTER_PATTERN_KEYS)[number] as (typeof INBOUND_FILTER_COLUMNS)[K]
  ]?: string[]
}

const filtersPatch = (filters: InboundFiltersPatch): FiltersPatch => {
  const patch: FiltersPatch = {}
  for (const key of INBOUND_FILTER_BOOLEAN_KEYS) {
    const value = filters[key]
    if (value !== undefined) patch[INBOUND_FILTER_COLUMNS[key]] = value
  }
  for (const key of INBOUND_FILTER_PATTERN_KEYS) {
    const value = filters[key]
    if (value !== undefined) patch[INBOUND_FILTER_COLUMNS[key]] = cleanPatterns(value)
  }
  return patch
}

const columnValue = <A>(patch: ConfigPatch<A>) => {
  if (patch._tag === "Keep") return undefined
  if (patch._tag === "Clear") return null
  return patch.value
}

export const projectConfigPatch = (input: UpdateProjectConfigInput) => ({
  projectRoot: columnValue(input.projectRoot),
  eventQuotaPerHour: columnValue(input.eventQuotaPerHour),
  transactionQuotaPerHour: columnValue(input.transactionQuotaPerHour),
  allowedDomains: whenSome(input.allowedDomains, cleanPatterns),
  ...whenSome(input.filters, filtersPatch),
  configRevision: sql`${projects.configRevision} + 1`,
})
