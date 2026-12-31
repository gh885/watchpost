import { InvalidError } from "@watchpost/failure"
import { atDatabase, type Queryable } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { projectKeys } from "../key/tables.ts"
import {
  INBOUND_FILTER_COLUMNS,
  type CreateProjectInput,
  type InboundFiltersPatch,
  type ProjectConfig,
} from "./model.ts"
import type { UpdateProjectConfigInput } from "./service.ts"
import { projectTeams, projects } from "./tables.ts"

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

const filtersPatch = (filters: InboundFiltersPatch) => ({
  ...(filters.localhost !== undefined
    ? { [INBOUND_FILTER_COLUMNS.localhost.column]: filters.localhost }
    : {}),
  ...(filters.browserExtensions !== undefined
    ? { [INBOUND_FILTER_COLUMNS.browserExtensions.column]: filters.browserExtensions }
    : {}),
  ...(filters.webCrawlers !== undefined
    ? { [INBOUND_FILTER_COLUMNS.webCrawlers.column]: filters.webCrawlers }
    : {}),
  ...(filters.errorMessages !== undefined
    ? { [INBOUND_FILTER_COLUMNS.errorMessages.column]: cleanPatterns(filters.errorMessages) }
    : {}),
  ...(filters.releases !== undefined
    ? { [INBOUND_FILTER_COLUMNS.releases.column]: cleanPatterns(filters.releases) }
    : {}),
  ...(filters.clientIps !== undefined
    ? { [INBOUND_FILTER_COLUMNS.clientIps.column]: cleanPatterns(filters.clientIps) }
    : {}),
  ...(filters.ignoreTransactions !== undefined
    ? {
        [INBOUND_FILTER_COLUMNS.ignoreTransactions.column]: cleanPatterns(
          filters.ignoreTransactions,
        ),
      }
    : {}),
})

import type { ConfigPatch } from "./patch.ts"

const patchValue = <A>(patch: ConfigPatch<A>): { readonly value?: A | null } => {
  if (patch._tag === "Keep") return {}
  return { value: patch._tag === "Set" ? patch.value : null }
}

export const projectConfigPatch = (input: UpdateProjectConfigInput) => {
  const projectRoot = patchValue(input.projectRoot)
  const eventQuota = patchValue(input.eventQuotaPerHour)
  const transactionQuota = patchValue(input.transactionQuotaPerHour)
  return {
    ...("value" in projectRoot ? { projectRoot: projectRoot.value } : {}),
    ...("value" in eventQuota ? { eventQuotaPerHour: eventQuota.value } : {}),
    ...("value" in transactionQuota ? { transactionQuotaPerHour: transactionQuota.value } : {}),
    ...(Option.isSome(input.allowedDomains)
      ? { allowedDomains: cleanPatterns(input.allowedDomains.value) }
      : {}),
    ...(Option.isSome(input.filters) ? filtersPatch(input.filters.value) : {}),
    configRevision: sql`${projects.configRevision} + 1`,
  }
}
