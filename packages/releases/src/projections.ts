import { NotFoundError } from "@watchpost/failure"
import {
  TxDb,
  type Queryable,
  atDatabase,
  decodeFirst,
  decodeRow,
  decodeRows,
  epochOf,
  epochOfNullable,
} from "@watchpost/postgres"
import { projectsByIds } from "@watchpost/projects/db"
import { and, asc, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import {
  IssueReleaseSchema,
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseIdSchema,
  ReleaseProjectSummarySchema,
  ReleaseSummarySchema,
} from "./model.ts"
import type { OrganizationRelease } from "./release-store.ts"
import { commits, deploys, releaseCommits, releaseProjects, releases } from "./schema.ts"

export const decodeReleaseId = decodeRow(ReleaseIdSchema)
const decodeSummaryFirst = decodeFirst(ReleaseSummarySchema)
export const decodeSummaries = decodeRows(ReleaseSummarySchema)
export const decodeIssueReleases = decodeRows(IssueReleaseSchema)
const decodeCommits = decodeRows(ReleaseCommitSchema)
export const decodeFileChanges = decodeRows(ReleaseFileChangeSchema)
export const decodeDeploy = decodeRow(ReleaseDeploySchema)
export const decodeDeploys = decodeRows(ReleaseDeploySchema)
const decodeProjectSummaries = decodeRows(ReleaseProjectSummarySchema)

const commitCountOf = sql<number>`(select count(*)::int from release_commits where release_commits.release_id = ${releases.id})`
const deployCountOf = sql<number>`(select count(*)::int from deploys where deploys.release_id = ${releases.id})`

export const summaryColumns = {
  version: releases.version,
  created_at: epochOf(releases.createdAt),
  released_at: epochOfNullable(releases.releasedAt),
  url: releases.url,
  status: releases.status,
  first_seen: epochOf(releaseProjects.firstSeen),
  last_seen: epochOf(releaseProjects.lastSeen),
  new_groups: releaseProjects.newGroups,
  commit_count: commitCountOf.mapWith(Number),
  deploy_count: deployCountOf.mapWith(Number),
}

export const deployColumns = {
  id: deploys.id,
  environment: deploys.environment,
  name: deploys.name,
  url: deploys.url,
  date_started: epochOfNullable(deploys.dateStarted),
  date_finished: epochOf(deploys.dateFinished),
}

const commitColumns = {
  id: commits.key,
  repository: commits.repository,
  message: commits.message,
  author_name: commits.authorName,
  author_email: commits.authorEmail,
  committed_at: epochOfNullable(commits.committedAt),
}

export const orgReleaseWhere = (organizationId: string, version: string) =>
  and(eq(releases.organizationId, organizationId), eq(releases.version, version))

export const projectReleaseWhere = (projectId: string, version: string) =>
  and(eq(releaseProjects.projectId, projectId), eq(releases.version, version))

export const decodeFirstReleaseId = ([row]: readonly { readonly id: string }[]) => {
  if (row === undefined) return Effect.succeedNone
  return Effect.asSome(decodeReleaseId(row.id))
}

export const lockReleaseById = Effect.fnUntraced(function* (releaseId: string) {
  const db = yield* TxDb
  const [row] = yield* db
    .select({ organizationId: releases.organizationId })
    .from(releases)
    .where(eq(releases.id, releaseId))
    .for("update")
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError({ detail: "Release 不存在" })
  return row
})

export const lockOrgReleaseId = (db: Queryable, organizationId: string, version: string) =>
  db
    .select({ id: releases.id })
    .from(releases)
    .where(orgReleaseWhere(organizationId, version))
    .for("update")
    .pipe(atDatabase, Effect.flatMap(decodeFirstReleaseId))

export const projectReleaseSummary = (db: Queryable, projectId: string, version: string) =>
  db
    .select(summaryColumns)
    .from(releaseProjects)
    .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
    .where(projectReleaseWhere(projectId, version))
    .limit(1)
    .pipe(atDatabase, Effect.flatMap(decodeSummaryFirst))

export const queryReleaseCommits = (db: Queryable, releaseId: string, limit?: number) => {
  const query = db
    .select(commitColumns)
    .from(releaseCommits)
    .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
    .where(eq(releaseCommits.releaseId, releaseId))
    .orderBy(asc(releaseCommits.order))
  return (limit === undefined ? query : query.limit(limit)).pipe(
    atDatabase,
    Effect.flatMap(decodeCommits),
  )
}

export const organizationReleaseOf = (db: Queryable, organizationId: string, version: string) =>
  Effect.gen(function* () {
    const [row] = yield* db
      .select({
        id: releases.id,
        version: releases.version,
        createdAt: epochOf(releases.createdAt),
        releasedAt: epochOfNullable(releases.releasedAt),
        url: releases.url,
        status: releases.status,
        commitCount: commitCountOf.mapWith(Number),
        deployCount: deployCountOf.mapWith(Number),
      })
      .from(releases)
      .where(orgReleaseWhere(organizationId, version))
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return Option.none()
    const id = yield* decodeReleaseId(row.id)
    const linked = yield* db
      .select({
        projectId: releaseProjects.projectId,
        newGroups: releaseProjects.newGroups,
        firstSeen: epochOf(releaseProjects.firstSeen),
        lastSeen: epochOf(releaseProjects.lastSeen),
      })
      .from(releaseProjects)
      .where(eq(releaseProjects.releaseId, id))
      .pipe(atDatabase)
    const projectRecords = yield* projectsByIds(
      db,
      linked.map((item) => item.projectId),
    )
    const slugOf = new Map(
      projectRecords.filter((record) => record.enabled).map((record) => [record.id, record.slug]),
    )
    const projectSummaries = yield* decodeProjectSummaries(
      linked
        .flatMap((item) => {
          const slug = slugOf.get(item.projectId)
          return slug === undefined ? [] : [{ ...item, slug }]
        })
        .toSorted((left, right) => left.slug.localeCompare(right.slug)),
    )
    const [lastCommit] = yield* queryReleaseCommits(db, id, 1)
    return Option.some({
      id,
      version: row.version,
      createdAt: row.createdAt,
      releasedAt: Option.fromNullOr(row.releasedAt),
      url: Option.fromNullOr(row.url),
      status: row.status,
      projects: projectSummaries,
      lastEvent:
        projectSummaries.length === 0
          ? Option.none()
          : Option.some(Math.max(...projectSummaries.map((p) => p.lastSeen))),
      commitCount: row.commitCount,
      deployCount: row.deployCount,
      lastCommit: Option.fromUndefinedOr(lastCommit),
    } satisfies OrganizationRelease)
  })
