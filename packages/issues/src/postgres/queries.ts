import type { IssueId } from "../model.ts"
import type { ProjectId } from "@watchpost/projects/model"
import type { Queryable } from "@watchpost/postgres"
import type { Cursor } from "@watchpost/model"
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import {
  IssueError,
  type IssueDetailOptions,
  type IssuePriority,
  type IssueStatus,
  type RecordInput,
  type SavedIssueView,
  type SavedIssueViewInput,
} from "../issue-store.ts"
import { DEFAULT_SEARCH_WINDOW_SECONDS, issueStats, toSeconds } from "./list-metrics.ts"
import { decodeIssue, groupHashes, issueActivities, issues, savedIssueViews } from "./schema.ts"

const toUnavailable = (cause: unknown): IssueError => new IssueError({ code: "Unavailable", cause })

export const recordIssue = Effect.fn("issues.record")(function* (
  db: Queryable,
  input: RecordInput,
) {
  const identity = and(
    eq(groupHashes.projectId, input.projectId),
    eq(groupHashes.strategy, input.strategy),
    eq(groupHashes.hash, input.hash),
  )
  yield* db
    .insert(groupHashes)
    .values({ projectId: input.projectId, strategy: input.strategy, hash: input.hash })
    .onConflictDoNothing()
    .pipe(Effect.mapError(toUnavailable))
  const hashes = yield* db
    .select()
    .from(groupHashes)
    .where(identity)
    .for("update")
    .pipe(Effect.mapError(toUnavailable))
  const hash = hashes[0]
  if (hash === undefined) return yield* toUnavailable("指纹锁定失败")
  const timestamp = toSeconds(input.timestamp)
  if (hash.issueId === null) {
    const rows = yield* db
      .insert(issues)
      .values({
        projectId: input.projectId,
        type: input.type,
        title: input.title,
        location: Option.getOrNull(input.location),
        level: Option.getOrNull(input.level),
        firstSeen: timestamp,
        lastSeen: timestamp,
        representativeEventId: input.eventId,
      })
      .returning({ id: issues.id })
      .pipe(Effect.mapError(toUnavailable))
    const row = rows[0]
    if (row === undefined) return yield* toUnavailable("Issue 写入没有返回行")
    yield* db
      .update(groupHashes)
      .set({ issueId: row.id })
      .where(identity)
      .pipe(Effect.mapError(toUnavailable))
    return { issueId: row.id, isNew: true }
  }
  const newer = sql`${timestamp} >= ${issues.lastSeen}`
  yield* db
    .update(issues)
    .set({
      count: sql`${issues.count} + 1`,
      firstSeen: sql`least(${issues.firstSeen}, ${timestamp})`,
      lastSeen: sql`greatest(${issues.lastSeen}, ${timestamp})`,
      level: sql`case when ${newer} then coalesce(${Option.getOrNull(input.level)}, ${issues.level}) else ${issues.level} end`,
      title: sql`case when ${newer} then ${input.title} else ${issues.title} end`,
      location: sql`case when ${newer} then coalesce(${Option.match(input.location, { onNone: () => null, onSome: (location) => JSON.stringify(location) })}::jsonb, ${issues.location}) else ${issues.location} end`,
      representativeEventId: sql`case when ${newer} then ${input.eventId} else ${issues.representativeEventId} end`,
    })
    .where(and(eq(issues.id, hash.issueId), eq(issues.projectId, input.projectId)))
    .pipe(Effect.mapError(toUnavailable))
  return { issueId: hash.issueId, isNew: false }
})

export const listTagValues = Effect.fn("issues.tagValues")(function* (
  db: Queryable,
  projectId: ProjectId,
  key: string,
  search: Option.Option<string>,
  limit: number,
) {
  const term = Option.getOrUndefined(search)
  const bounded = Math.max(1, Math.min(limit, 50))
  if (key === "environment") {
    const rows = yield* db
      .select({
        value: sql<string>`e.environment`,
        count: sql<number>`count(*)::int`,
      })
      .from(sql`events e`)
      .where(
        sql`e.project_id = ${projectId} and e.environment is not null ${
          term !== undefined && term !== ""
            ? sql`and strpos(lower(e.environment), lower(${term})) > 0`
            : sql``
        }`,
      )
      .groupBy(sql`e.environment`)
      .orderBy(sql`count(*) desc`, sql`e.environment asc`)
      .limit(bounded)
    return { values: rows }
  }
  if (key === "assigned") {
    const rows = yield* db
      .select({ value: issues.assigneeId, count: sql<number>`count(*)::int` })
      .from(issues)
      .where(
        and(
          eq(issues.projectId, projectId),
          isNotNull(issues.assigneeId),
          term !== undefined && term !== ""
            ? sql`strpos(lower(${issues.assigneeId}), lower(${term})) > 0`
            : undefined,
        ),
      )
      .groupBy(issues.assigneeId)
      .orderBy(sql`count(*) desc`, asc(issues.assigneeId))
      .limit(bounded)
    return {
      values: rows.flatMap((row) =>
        row.value === null ? [] : [{ value: row.value, count: row.count }],
      ),
    }
  }
  return { values: [] }
}, Effect.mapError(toUnavailable))

function savedViewValues(input: SavedIssueViewInput) {
  return {
    name: input.name,
    query: input.query,
    sort: Option.getOrNull(input.sort),
    range: Option.getOrNull(input.range),
    environment: Option.getOrNull(input.environment),
    status: Option.getOrNull(input.status),
    view: Option.getOrNull(input.view),
    trend: Option.getOrNull(input.trend),
    start: Option.getOrNull(input.start),
    end: Option.getOrNull(input.end),
  }
}

function decodeSavedIssueView(row: typeof savedIssueViews.$inferSelect): SavedIssueView {
  return {
    id: row.id,
    project_id: row.projectId,
    owner_id: row.ownerId,
    name: row.name,
    query: row.query,
    sort: Option.fromNullOr(row.sort),
    range: Option.fromNullOr(row.range),
    environment: Option.fromNullOr(row.environment),
    status: Option.fromNullOr(row.status),
    view: Option.fromNullOr(row.view),
    trend: Option.fromNullOr(row.trend),
    start: Option.fromNullOr(row.start),
    end: Option.fromNullOr(row.end),
  }
}

export const listSavedViews = Effect.fn("issues.listViews")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
) {
  const rows = yield* db
    .select()
    .from(savedIssueViews)
    .where(and(eq(savedIssueViews.projectId, projectId), eq(savedIssueViews.ownerId, ownerId)))
    .orderBy(asc(savedIssueViews.createdAt), asc(savedIssueViews.id))
  return rows.map(decodeSavedIssueView)
}, Effect.mapError(toUnavailable))

export const createSavedView = Effect.fn("issues.createView")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
  input: SavedIssueViewInput,
) {
  const rows = yield* db
    .insert(savedIssueViews)
    .values({ projectId, ownerId, ...savedViewValues(input) })
    .returning()
  const row = rows[0]
  if (row === undefined) return yield* toUnavailable("视图写入没有返回行")
  return decodeSavedIssueView(row)
}, Effect.mapError(toUnavailable))

export const updateSavedView = Effect.fn("issues.updateView")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
  input: SavedIssueViewInput,
) {
  const rows = yield* db
    .update(savedIssueViews)
    .set(savedViewValues(input))
    .where(
      and(
        eq(savedIssueViews.id, viewId),
        eq(savedIssueViews.projectId, projectId),
        eq(savedIssueViews.ownerId, ownerId),
      ),
    )
    .returning()
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* new IssueError({ code: "NotFound", cause: viewId })
  return decodeSavedIssueView(row)
})

export const deleteSavedView = Effect.fn("issues.deleteView")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
) {
  const rows = yield* db
    .delete(savedIssueViews)
    .where(
      and(
        eq(savedIssueViews.id, viewId),
        eq(savedIssueViews.projectId, projectId),
        eq(savedIssueViews.ownerId, ownerId),
      ),
    )
    .returning({ id: savedIssueViews.id })
  return { deleted: rows.length > 0 }
}, Effect.mapError(toUnavailable))

const issueTarget = (projectId: ProjectId, issueId: IssueId) =>
  and(eq(issues.projectId, projectId), eq(issues.id, issueId))

const updateIssue = Effect.fn("issues.update")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  patch: { readonly priority?: IssuePriority; readonly assigneeId?: string | null },
) {
  const rows = yield* db
    .update(issues)
    .set(patch)
    .where(issueTarget(projectId, issueId))
    .returning()
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* new IssueError({ code: "NotFound", cause: issueId })
  return yield* decodeIssue(row)
})

export const getIssue = Effect.fn("issues.get")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueDetailOptions,
) {
  const rows = yield* db
    .select()
    .from(issues)
    .where(issueTarget(projectId, issueId))
    .limit(1)
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* new IssueError({ code: "NotFound", cause: issueId })
  const now = yield* DateTime.now
  const end = Option.getOrElse(options.end, () => DateTime.toEpochMillis(now) / 1000)
  const start = Option.getOrElse(options.start, () =>
    Math.max(0, end - DEFAULT_SEARCH_WINDOW_SECONDS),
  )
  const stats = yield* issueStats(
    db,
    projectId,
    [issueId],
    Option.getOrElse(options.trend, () => "auto" as const),
    { start, end },
    Option.toArray(options.environment),
    options.release,
  )
  const entry = stats.get(issueId)
  return yield* decodeIssue({
    ...row,
    user_count: entry?.users,
    period_count: entry?.periodEvents,
    period_user_count: entry?.periodUsers,
    trend: entry?.trend,
    trend_start: entry?.trendStart,
    trend_interval: entry?.trendInterval,
  })
})

export const listStatusActivity = Effect.fn("issues.listStatusActivity")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  limit: number,
  cursor: Option.Option<Cursor>,
) {
  const scope = and(eq(issueActivities.projectId, projectId), eq(issueActivities.issueId, issueId))
  const page = db
    .select()
    .from(issueActivities)
    .where(
      and(
        scope,
        Option.match(cursor, {
          onNone: () => undefined,
          onSome: ({ id }) => {
            const position = db
              .select({ createdAt: issueActivities.createdAt, id: issueActivities.id })
              .from(issueActivities)
              .where(and(scope, eq(issueActivities.id, id)))
            return sql`(${issueActivities.createdAt}, ${issueActivities.id}) < (${position})`
          },
        }),
      ),
    )
    .orderBy(desc(issueActivities.createdAt), desc(issueActivities.id))
    .limit(limit + 1)
    .as("activity_page")
  const rows = yield* db
    .select({
      activity: {
        id: page.id,
        actorId: page.actorId,
        previousStatus: page.previousStatus,
        status: page.status,
        createdAt: page.createdAt,
      },
    })
    .from(issues)
    .leftJoinLateral(page, sql`true`)
    .where(issueTarget(projectId, issueId))
    .orderBy(desc(page.createdAt), desc(page.id))
    .pipe(Effect.mapError(toUnavailable))
  if (rows.length === 0) return yield* new IssueError({ code: "NotFound", cause: issueId })
  const selected = rows
    .flatMap(({ activity }) => (activity === null ? [] : [activity]))
    .slice(0, limit)
  const last = selected.at(-1)
  return {
    items: selected.map(({ id, actorId, previousStatus, status, createdAt }) => ({
      id,
      actorId,
      previousStatus,
      status,
      timestamp: createdAt.getTime() / 1000,
    })),
    nextCursor:
      last !== undefined && rows.length > limit
        ? Option.some({ id: last.id, timestamp: last.createdAt.getTime() })
        : Option.none(),
  }
})

export const setIssuePriority = Effect.fn("issues.setPriority")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  priority: IssuePriority,
) {
  return yield* updateIssue(db, projectId, issueId, { priority })
})

export const setIssueAssignee = Effect.fn("issues.setAssignee")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  assigneeId: Option.Option<string>,
) {
  return yield* updateIssue(db, projectId, issueId, { assigneeId: Option.getOrNull(assigneeId) })
})

export const setIssueStatus = Effect.fn("issues.setStatus")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actorId: string,
) {
  const target = issueTarget(projectId, issueId)
  const current = yield* db
    .select()
    .from(issues)
    .where(target)
    .for("update")
    .pipe(Effect.mapError(toUnavailable))
  const previous = current[0]
  if (previous === undefined) return yield* new IssueError({ code: "NotFound", cause: issueId })
  if (previous.status === status) return yield* decodeIssue(previous)
  const rows = yield* db
    .update(issues)
    .set({ status })
    .where(target)
    .returning()
    .pipe(Effect.mapError(toUnavailable))
  yield* db
    .insert(issueActivities)
    .values({ projectId, issueId, actorId, previousStatus: previous.status, status })
    .pipe(Effect.mapError(toUnavailable))
  return yield* decodeIssue(rows[0])
})
