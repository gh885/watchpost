import { LevelSchema, LocationSchema } from "@watchpost/events/interfaces"
import { CorruptError, InvalidError, NotFoundError, UnavailableError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  type Queryable,
  atDatabase,
  decodeRows,
  epochOf,
  toDate,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, asc, desc, eq, inArray, sql, type SQLWrapper } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { issueActionLog } from "../../action-log/tables.ts"
import type { EventTable } from "../event-table.ts"
import { type IssueId, MergedIssueSchema } from "../model.ts"
import { groupHashes, groupReleases, issueMerges, issueRedirects, issues } from "../tables.ts"
import { decodeIssueId, issueTarget, recordApiAction } from "./audit.ts"
import { getIssue } from "./triage.ts"

const decodeLevel = (value: string | null) =>
  value === null ? null : Option.getOrNull(Schema.decodeUnknownOption(LevelSchema)(value))
const decodeLocation = (value: unknown) =>
  Option.getOrNull(Schema.decodeUnknownOption(LocationSchema)(value))

const rawIssueColumns = {
  id: issues.id,
  type: issues.type,
  issueCategory: issues.issueCategory,
  title: issues.title,
  location: issues.location,
  level: issues.level,
  status: issues.status,
  priority: issues.priority,
  ignoreUntil: issues.ignoreUntil,
  ignoreCount: issues.ignoreCount,
  ignoreWindow: issues.ignoreWindow,
  ignoreUserCount: issues.ignoreUserCount,
  ignoreUserWindow: issues.ignoreUserWindow,
  ignoreState: issues.ignoreState,
  assigneeId: issues.assigneeId,
  count: issues.count,
  firstSeen: issues.firstSeen,
  lastSeen: issues.lastSeen,
  representativeEventId: issues.representativeEventId,
}

const hashPairCondition = (
  hashes: readonly { readonly strategy: string; readonly hash: string }[],
) =>
  sql`(${groupHashes.strategy}, ${groupHashes.hash}) in (${sql.join(
    hashes.map((item) => sql`(${item.strategy}, ${item.hash})`),
    sql`, `,
  )})`

const eventHashCondition = (
  events: EventTable,
  hashes: readonly { readonly strategy: string; readonly hash: string }[],
) =>
  sql`(${events}."grouping"->>'strategy', ${events}."grouping"->>'hash') in (${sql.join(
    hashes.map((item) => sql`(${item.strategy}, ${item.hash})`),
    sql`, `,
  )})`

const eventWindow = (
  events: EventTable,
  projectId: ProjectId,
  issueId: string,
  hashes: readonly { readonly strategy: string; readonly hash: string }[],
) =>
  and(
    sql`${events}."project_id" = ${projectId}`,
    sql`${events}."issue_id" = ${issueId}`,
    eventHashCondition(events, hashes),
  )

const summarizeEvents = Effect.fnUntraced(function* (
  db: Queryable,
  events: EventTable,
  where: SQLWrapper | undefined,
) {
  const { rows } = yield* db.execute<{
    count: number
    first_seen: Date | null
    last_seen: Date | null
  }>(
    sql`
      select count(*)::int as count,
             min(${events}."timestamp") as first_seen,
             max(${events}."timestamp") as last_seen
      from ${events}
      where ${where}
    `,
  )
  const stats = rows[0]
  if (stats === undefined || stats.count === 0) {
    return { count: 0, firstSeen: null, lastSeen: null, latest: undefined }
  }
  const latest = yield* db.execute<{
    event_id: string
    title: string
    level: string | null
    location: unknown
  }>(
    sql`
      select ${events}."event_id", ${events}."title", ${events}."level", ${events}."location"
      from ${events}
      where ${where}
      order by ${events}."timestamp" desc, ${events}."id" desc
      limit 1
    `,
  )
  return {
    count: stats.count,
    firstSeen: stats.first_seen,
    lastSeen: stats.last_seen,
    latest: latest.rows[0],
  }
}, atDatabase)

const recomputeIssueFromEvents = Effect.fnUntraced(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: string,
) {
  const summary = yield* summarizeEvents(
    db,
    events,
    sql`${events}."project_id" = ${projectId} and ${events}."issue_id" = ${issueId}`,
  )
  const target = and(eq(issues.projectId, projectId), eq(issues.id, issueId))
  if (summary.count === 0) {
    yield* db.update(issues).set({ count: 0 }).where(target).pipe(atDatabase)
    return
  }
  const row = summary.latest
  if (row === undefined) return
  yield* db
    .update(issues)
    .set({
      count: summary.count,
      firstSeen: summary.firstSeen ?? toDate(0),
      lastSeen: summary.lastSeen ?? toDate(0),
      representativeEventId: row.event_id,
      title: row.title,
      level: decodeLevel(row.level),
      location: decodeLocation(row.location),
    })
    .where(target)
    .pipe(atDatabase)
})

export const resolveIssueId = Effect.fn("IssueStore.resolveId")(function* (
  projectId: ProjectId,
  issueId: IssueId,
) {
  const db = yield* Db
  let current = issueId
  const seen = new Set<string>([current])
  for (let hops = 0; hops < 8; hops += 1) {
    const [row] = yield* db
      .select({ issueId: issueRedirects.issueId })
      .from(issueRedirects)
      .where(
        and(eq(issueRedirects.projectId, projectId), eq(issueRedirects.previousIssueId, current)),
      )
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return current
    const next = yield* decodeIssueId(row.issueId)
    if (seen.has(next)) {
      return yield* new CorruptError({ reason: "Issue 重定向成环" })
    }
    seen.add(next)
    current = next
  }
  return yield* new CorruptError({ reason: "Issue 重定向链过长" })
})

export const mergeIssues = Effect.fn("IssueStore.merge")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueIds: readonly IssueId[],
  actorId: string,
) {
  const db = yield* TxDb
  const ids = [...new Set(issueIds)]
  if (ids.length < 2) return yield* new InvalidError({ reason: "至少需要合并两个 Issue" })
  yield* db
    .select({ issueId: groupHashes.issueId })
    .from(groupHashes)
    .where(and(eq(groupHashes.projectId, projectId), inArray(groupHashes.issueId, ids)))
    .orderBy(asc(groupHashes.issueId), asc(groupHashes.strategy), asc(groupHashes.hash))
    .for("update")
    .pipe(atDatabase)
  const rows = yield* db
    .select(rawIssueColumns)
    .from(issues)
    .where(and(eq(issues.projectId, projectId), inArray(issues.id, ids)))
    .orderBy(asc(issues.id))
    .for("update")
    .pipe(atDatabase)
  if (rows.length !== ids.length) return yield* new NotFoundError()
  if (rows.some((row) => row.type !== "error" || row.issueCategory !== "error")) {
    return yield* new InvalidError({ reason: "只能合并错误类型的问题" })
  }
  const ordered = rows.toSorted(
    (a, b) =>
      a.firstSeen.getTime() - b.firstSeen.getTime() ||
      b.count - a.count ||
      a.id.localeCompare(b.id),
  )
  const primary = ordered[0]
  if (primary === undefined) return yield* new NotFoundError()
  const children = ordered.slice(1)
  const childIds = yield* Effect.forEach(children, (child) => decodeIssueId(child.id), {
    concurrency: 1,
  })
  let latest = {
    lastSeen: primary.lastSeen,
    title: primary.title,
    location: primary.location,
    level: primary.level,
    representativeEventId: primary.representativeEventId,
  }
  let totalCount = primary.count
  let firstSeen = primary.firstSeen

  for (const child of children) {
    const childHashes = yield* db
      .select({ strategy: groupHashes.strategy, hash: groupHashes.hash })
      .from(groupHashes)
      .where(and(eq(groupHashes.projectId, projectId), eq(groupHashes.issueId, child.id)))
      .orderBy(asc(groupHashes.strategy), asc(groupHashes.hash))
      .pipe(atDatabase)
    const childReleases = yield* db
      .select()
      .from(groupReleases)
      .where(eq(groupReleases.issueId, child.id))
      .pipe(atDatabase)
    const snapshot = {
      type: child.type,
      title: child.title,
      location: child.location,
      level: child.level,
      status: child.status,
      priority: child.priority,
      assigneeId: child.assigneeId,
      ignoreUntil: child.ignoreUntil === null ? null : child.ignoreUntil.getTime() / 1000,
      ignoreCount: child.ignoreCount,
      ignoreWindow: child.ignoreWindow,
      ignoreUserCount: child.ignoreUserCount,
      ignoreUserWindow: child.ignoreUserWindow,
      ignoreState: child.ignoreState,
      representativeEventId: child.representativeEventId,
      count: child.count,
      firstSeen: child.firstSeen.getTime() / 1000,
      lastSeen: child.lastSeen.getTime() / 1000,
    }
    const releaseSnapshots: {
      readonly releaseId: string
      readonly environment: string
      readonly firstSeen: number
      readonly lastSeen: number
      readonly newToParent: boolean
    }[] = []
    for (const release of childReleases) {
      const [existing] = yield* db
        .select({ issueId: groupReleases.issueId })
        .from(groupReleases)
        .where(
          and(
            eq(groupReleases.issueId, primary.id),
            eq(groupReleases.releaseId, release.releaseId),
            eq(groupReleases.environment, release.environment),
          ),
        )
        .limit(1)
        .pipe(atDatabase)
      if (existing === undefined) {
        yield* db
          .insert(groupReleases)
          .values({
            issueId: primary.id,
            releaseId: release.releaseId,
            environment: release.environment,
            firstSeen: release.firstSeen,
            lastSeen: release.lastSeen,
          })
          .pipe(atDatabase)
      } else {
        yield* db
          .update(groupReleases)
          .set({
            firstSeen: sql`least(${groupReleases.firstSeen}, ${release.firstSeen})`,
            lastSeen: sql`greatest(${groupReleases.lastSeen}, ${release.lastSeen})`,
          })
          .where(
            and(
              eq(groupReleases.issueId, primary.id),
              eq(groupReleases.releaseId, release.releaseId),
              eq(groupReleases.environment, release.environment),
            ),
          )
          .pipe(atDatabase)
      }
      releaseSnapshots.push({
        releaseId: release.releaseId,
        environment: release.environment,
        firstSeen: release.firstSeen.getTime() / 1000,
        lastSeen: release.lastSeen.getTime() / 1000,
        newToParent: existing === undefined,
      })
    }
    yield* db
      .update(events)
      .set({ issueId: primary.id })
      .where(and(eq(events.projectId, projectId), eq(events.issueId, child.id)))
      .pipe(atDatabase)
    yield* db
      .update(groupHashes)
      .set({ issueId: primary.id })
      .where(and(eq(groupHashes.projectId, projectId), eq(groupHashes.issueId, child.id)))
      .pipe(atDatabase)
    yield* db
      .update(issueActionLog)
      .set({
        issueId: primary.id,
        data: sql`jsonb_set(${issueActionLog.data}, '{issueId}', to_jsonb(${primary.id}::text))`,
      })
      .where(and(eq(issueActionLog.projectId, projectId), eq(issueActionLog.issueId, child.id)))
      .pipe(atDatabase)
    yield* db
      .update(issueMerges)
      .set({ parentIssueId: primary.id })
      .where(eq(issueMerges.parentIssueId, child.id))
      .pipe(atDatabase)
    yield* db
      .update(issueRedirects)
      .set({ issueId: primary.id })
      .where(eq(issueRedirects.issueId, child.id))
      .pipe(atDatabase)
    yield* db
      .insert(issueMerges)
      .values([
        {
          childIssueId: child.id,
          projectId,
          parentIssueId: primary.id,
          hashes: childHashes,
          snapshot,
          releases: releaseSnapshots,
          actorId,
        },
      ])
      .pipe(atDatabase)
    yield* db
      .insert(issueRedirects)
      .values({ previousIssueId: child.id, projectId, issueId: primary.id })
      .onConflictDoUpdate({
        target: issueRedirects.previousIssueId,
        set: { issueId: primary.id, projectId },
      })
      .pipe(atDatabase)
    totalCount += child.count
    if (child.firstSeen.getTime() < firstSeen.getTime()) firstSeen = child.firstSeen
    if (child.lastSeen.getTime() > latest.lastSeen.getTime()) {
      latest = {
        lastSeen: child.lastSeen,
        title: child.title,
        location: child.location,
        level: child.level,
        representativeEventId: child.representativeEventId,
      }
    }
    yield* db
      .delete(issues)
      .where(and(eq(issues.projectId, projectId), eq(issues.id, child.id)))
      .pipe(atDatabase)
  }

  yield* db
    .update(issues)
    .set({
      count: totalCount,
      firstSeen,
      lastSeen: latest.lastSeen,
      title: latest.title,
      location: latest.location,
      level: latest.level,
      representativeEventId: latest.representativeEventId,
    })
    .where(and(eq(issues.projectId, projectId), eq(issues.id, primary.id)))
    .pipe(atDatabase)
  const parentId = yield* decodeIssueId(primary.id)
  yield* recordApiAction(db, projectId, actorId, {
    type: "issues_merged",
    issueId: parentId,
    childIssueIds: childIds,
  })
  return { parent: parentId, children: childIds }
})

export const listMergedIssues = Effect.fn("IssueStore.listMerged")(function* (
  projectId: ProjectId,
  issueId: IssueId,
) {
  const rows = yield* (yield* Db)
    .select({
      id: issueMerges.childIssueId,
      title: sql<string>`${issueMerges.snapshot}->>'title'`,
      mergedAt: epochOf(issueMerges.mergedAt),
      actorId: issueMerges.actorId,
    })
    .from(issueMerges)
    .where(and(eq(issueMerges.projectId, projectId), eq(issueMerges.parentIssueId, issueId)))
    .orderBy(desc(issueMerges.mergedAt), desc(issueMerges.childIssueId))
    .pipe(atDatabase)
  return yield* decodeRows(MergedIssueSchema)(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      merged_at: row.mergedAt,
      actor_id: row.actorId,
    })),
  )
})

export const unmergeIssue = Effect.fn("IssueStore.unmerge")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  mergedIssueId: IssueId,
  actorId: string,
) {
  const db = yield* TxDb
  const [merge] = yield* db
    .select()
    .from(issueMerges)
    .where(
      and(
        eq(issueMerges.projectId, projectId),
        eq(issueMerges.parentIssueId, issueId),
        eq(issueMerges.childIssueId, mergedIssueId),
      ),
    )
    .limit(1)
    .pipe(atDatabase)
  if (merge === undefined) return yield* new NotFoundError()
  const hashes = merge.hashes
  yield* db
    .select({ hash: groupHashes.hash })
    .from(groupHashes)
    .where(
      and(
        eq(groupHashes.projectId, projectId),
        eq(groupHashes.issueId, issueId),
        hashPairCondition(hashes),
      ),
    )
    .orderBy(asc(groupHashes.issueId), asc(groupHashes.strategy), asc(groupHashes.hash))
    .for("update")
    .pipe(atDatabase)
  const [parent] = yield* db
    .select(rawIssueColumns)
    .from(issues)
    .where(issueTarget(projectId, issueId))
    .for("update")
    .pipe(atDatabase)
  if (parent === undefined) return yield* new NotFoundError()
  const summary = yield* summarizeEvents(
    db,
    events,
    eventWindow(events, projectId, parent.id, hashes),
  )
  const snapshot = merge.snapshot
  const representative = summary.latest
  const [created] = yield* db
    .insert(issues)
    .values([
      {
        projectId,
        type: snapshot.type,
        title: representative?.title ?? snapshot.title,
        location:
          representative === undefined
            ? snapshot.location
            : decodeLocation(representative.location),
        level: representative === undefined ? snapshot.level : decodeLevel(representative.level),
        status: snapshot.status,
        priority: snapshot.priority,
        assigneeId: snapshot.assigneeId,
        ignoreUntil:
          snapshot.ignoreUntil === null || snapshot.ignoreUntil === undefined
            ? null
            : toDate(snapshot.ignoreUntil),
        ignoreCount: snapshot.ignoreCount ?? null,
        ignoreWindow: snapshot.ignoreWindow ?? null,
        ignoreUserCount: snapshot.ignoreUserCount ?? null,
        ignoreUserWindow: snapshot.ignoreUserWindow ?? null,
        ignoreState: snapshot.ignoreState ?? null,
        count: summary.count > 0 ? summary.count : snapshot.count,
        firstSeen: summary.firstSeen ?? toDate(snapshot.firstSeen),
        lastSeen: summary.lastSeen ?? toDate(snapshot.lastSeen),
        representativeEventId: representative?.event_id ?? snapshot.representativeEventId,
      },
    ])
    .returning({ id: issues.id })
    .pipe(atDatabase)
  if (created === undefined) return yield* new UnavailableError({ reason: "Issue 写入没有返回行" })
  const newIssueId = yield* decodeIssueId(created.id)
  yield* db
    .execute(sql`
      update ${events}
      set "issue_id" = ${created.id}
      where ${eventWindow(events, projectId, parent.id, hashes)}
    `)
    .pipe(atDatabase)
  yield* db
    .update(groupHashes)
    .set({ issueId: created.id })
    .where(
      and(
        eq(groupHashes.projectId, projectId),
        eq(groupHashes.issueId, parent.id),
        hashPairCondition(hashes),
      ),
    )
    .pipe(atDatabase)
  if (merge.releases.length > 0) {
    yield* db
      .insert(groupReleases)
      .values(
        merge.releases.map((release) => ({
          issueId: created.id,
          releaseId: release.releaseId,
          environment: release.environment,
          firstSeen: new Date(release.firstSeen * 1000),
          lastSeen: new Date(release.lastSeen * 1000),
        })),
      )
      .onConflictDoNothing()
      .pipe(atDatabase)
    for (const release of merge.releases) {
      if (!release.newToParent) continue
      yield* db
        .delete(groupReleases)
        .where(
          and(
            eq(groupReleases.issueId, parent.id),
            eq(groupReleases.releaseId, release.releaseId),
            eq(groupReleases.environment, release.environment),
          ),
        )
        .pipe(atDatabase)
    }
  }
  yield* db.delete(issueMerges).where(eq(issueMerges.childIssueId, mergedIssueId)).pipe(atDatabase)
  yield* db
    .insert(issueRedirects)
    .values({ previousIssueId: mergedIssueId, projectId, issueId: created.id })
    .onConflictDoUpdate({
      target: issueRedirects.previousIssueId,
      set: { issueId: created.id, projectId },
    })
    .pipe(atDatabase)
  yield* recomputeIssueFromEvents(db, events, projectId, parent.id)
  yield* recordApiAction(db, projectId, actorId, {
    type: "issues_unmerged",
    issueId,
    mergedIssueId,
    unmergedIssueId: newIssueId,
  })
  return yield* getIssue(events, projectId, newIssueId, {
    environment: Option.none(),
    release: Option.none(),
    trend: Option.none(),
    start: Option.none(),
    end: Option.none(),
  }).pipe(Effect.provideService(Db, db))
})
