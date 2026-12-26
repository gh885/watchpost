import { InvalidError } from "@watchpost/failure"
import { atDatabase, type Queryable } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { projectKeys } from "../key/tables.ts"
import type { InboundFiltersPatch, OrganizationId, Slug, TeamId } from "./model.ts"
import { projectTeams, projects } from "./tables.ts"

export const enabledProject = (projectId: string) =>
  and(eq(projects.id, projectId), eq(projects.enabled, true))

export const insertProjectGraph = (
  tx: Queryable,
  input: {
    readonly projectId: string
    readonly organizationId: OrganizationId
    readonly slug: Slug
    readonly teamIds: readonly TeamId[]
    readonly publicKey: string
    readonly platform: Option.Option<string>
    readonly projectRoot: Option.Option<string>
    readonly rejectDuplicateSlug?: boolean
  },
) =>
  Effect.gen(function* () {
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
  ...(filters.localhost !== undefined ? { filterLocalhost: filters.localhost } : {}),
  ...(filters.browserExtensions !== undefined
    ? { filterBrowserExtensions: filters.browserExtensions }
    : {}),
  ...(filters.webCrawlers !== undefined ? { filterWebCrawlers: filters.webCrawlers } : {}),
  ...(filters.errorMessages !== undefined
    ? { filteredErrorMessages: cleanPatterns(filters.errorMessages) }
    : {}),
  ...(filters.releases !== undefined ? { filteredReleases: cleanPatterns(filters.releases) } : {}),
  ...(filters.clientIps !== undefined ? { filteredIps: cleanPatterns(filters.clientIps) } : {}),
  ...(filters.ignoreTransactions !== undefined
    ? { filteredTransactions: cleanPatterns(filters.ignoreTransactions) }
    : {}),
})

export const projectConfigPatch = (input: {
  readonly projectRoot: Option.Option<Option.Option<string>>
  readonly eventQuotaPerHour: Option.Option<Option.Option<number>>
  readonly transactionQuotaPerHour: Option.Option<Option.Option<number>>
  readonly allowedDomains: Option.Option<readonly string[]>
  readonly filters: Option.Option<InboundFiltersPatch>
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
  ...(Option.isSome(input.allowedDomains)
    ? { allowedDomains: cleanPatterns(input.allowedDomains.value) }
    : {}),
  ...(Option.isSome(input.filters) ? filtersPatch(input.filters.value) : {}),
  configRevision: sql`${projects.configRevision} + 1`,
})
