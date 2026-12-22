import { InvalidError } from "@watchpost/failure"
import type { Queryable } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { OrganizationId, Slug, TeamId } from "../index.ts"
import { projectKeys } from "../key/tables.ts"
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

export const projectConfigPatch = (input: {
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
