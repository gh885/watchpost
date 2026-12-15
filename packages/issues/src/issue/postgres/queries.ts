import { NotFoundError, UnavailableError } from "@watchpost/failure"
import { atDecode, toDate, atDatabase, type Queryable } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { type Cursor } from "@watchpost/wire"
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"

import { recordAction } from "../../action-log/postgres.ts"
import type { ActionError, RecordActionInput } from "../../action-log/service.ts"
import type { EventTable } from "../event-table.ts"
import {
  type IssueId,
  IssueIdSchema,
  type IssuePriority,
  type IssueStatus,
  type IssueTagSort,
  type SavedIssueView,
  type SavedIssueViewInput,
} from "../model.ts"
import type { IssueDetailOptions, IssueError, IssueTagsOptions, RecordInput } from "../service.ts"
import {
  decodeGroupHash,
  decodeIssue,
  decodeSavedIssueView,
  decodeStatusActivity,
  encodeIssueInsert,
  encodeIssueUpdate,
  encodeSavedIssueViewInsert,
  encodeSavedIssueViewUpdate,
  groupHashes,
  groupReleases,
  groupResolutions,
  issueActivities,
  issues,
  savedIssueViews,
} from "../tables.ts"
import { DEFAULT_SEARCH_WINDOW_SECONDS, issueStats } from "./list/metrics.ts"

const recordIssueAction = (db: Queryable, input: RecordActionInput) =>
  recordAction(db, input).pipe(Effect.mapError((error: ActionError): IssueError => error))

const REGRESSION_GRACE_SECONDS = 5

const resolutionTime = Effect.fn("issues.resolutionTime")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
) {
  const rows = yield* db
    .select({
      at: sql<number>`coalesce(extract(epoch from max(${issueActivities.createdAt})), 0)`.mapWith(
        Number,
      ),
    })
    .from(issueActivities)
    .where(
      and(
        eq(issueActivities.projectId, projectId),
        eq(issueActivities.issueId, issueId),
        eq(issueActivities.status, "resolved"),
      ),
    )
    .pipe(atDatabase)
  return rows[0]?.at ?? 0
})

const resolutionAnchor = Effect.fn("issues.resolutionAnchor")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
) {
  const rows = yield* db
    .select({ anchorAt: groupResolutions.anchorAt })
    .from(groupResolutions)
    .where(and(eq(groupResolutions.projectId, projectId), eq(groupResolutions.issueId, issueId)))
    .limit(1)
    .pipe(atDatabase)
  return Option.fromNullishOr(rows[0]?.anchorAt)
})

const isRegression = Effect.fn("issues.isRegression")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
  eventTimestamp: Date,
  existing: { readonly status: IssueStatus; readonly lastSeen: Date },
  release: Option.Option<{ readonly createdAt: number }>,
) {
  if (existing.status !== "resolved") return Option.none<number>()
  const anchor = yield* resolutionAnchor(db, projectId, issueId)
  if (Option.isSome(anchor)) {
    if (Option.isNone(release)) return Option.none<number>()
    if (release.value.createdAt * 1000 <= anchor.value.getTime()) return Option.none<number>()
  }
  const resolvedAt = yield* resolutionTime(db, projectId, issueId)
  const lastSeen = existing.lastSeen.getTime() / 1000
  const latest = Math.max(eventTimestamp.getTime() / 1000, lastSeen)
  const boundary = resolvedAt > 0 ? resolvedAt : lastSeen
  return latest - REGRESSION_GRACE_SECONDS > boundary ? Option.some(boundary) : Option.none()
})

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
    .pipe(atDatabase)
  const hashes = yield* db.select().from(groupHashes).where(identity).for("update").pipe(atDatabase)
  const locked = hashes[0]
  if (locked === undefined) return yield* new UnavailableError({ reason: "指纹锁定失败" })
  const hash = yield* decodeGroupHash(locked)
  if (hash.issueId === null) {
    const values = yield* encodeIssueInsert({
      projectId: input.projectId,
      type: input.type,
      title: input.title,
      location: input.location,
      level: input.level,
      firstSeen: input.timestamp,
      lastSeen: input.timestamp,
      representativeEventId: input.eventId,
    }).pipe(atDecode)
    const rows = yield* db
      .insert(issues)
      .values(values)
      .returning({ id: issues.id })
      .pipe(atDatabase)
    const row = rows[0]
    if (row === undefined) return yield* new UnavailableError({ reason: "Issue 写入没有返回行" })
    yield* db.update(groupHashes).set({ issueId: row.id }).where(identity).pipe(atDatabase)
    const issueId = yield* Schema.decodeEffect(IssueIdSchema)(row.id).pipe(atDecode)
    yield* recordIssueAction(db, {
      projectId: input.projectId,
      actorId: Option.none(),
      source: "ingest",
      action: {
        type: "event_counted",
        issueId,
        eventId: input.eventId,
        timestamp: input.timestamp,
      },
    })
    yield* recordIssueAction(db, {
      projectId: input.projectId,
      actorId: Option.none(),
      source: "ingest",
      action: {
        type: "issue_created",
        issueId,
        eventId: input.eventId,
        timestamp: input.timestamp,
      },
    })
    return { issueId, isNew: true }
  }
  const timestamp = toDate(input.timestamp)
  const newer = sql`${timestamp} >= ${issues.lastSeen}`
  const current = yield* db
    .select({ status: issues.status, lastSeen: issues.lastSeen })
    .from(issues)
    .where(and(eq(issues.id, hash.issueId), eq(issues.projectId, input.projectId)))
    .for("update")
    .pipe(atDatabase)
  const existing = current[0]
  if (existing === undefined) return yield* new UnavailableError({ reason: "Issue 已被删除" })
  const regression = yield* isRegression(
    db,
    input.projectId,
    hash.issueId,
    timestamp,
    existing,
    input.release,
  )
  yield* db
    .update(issues)
    .set({
      count: sql`${issues.count} + 1`,
      firstSeen: sql`least(${issues.firstSeen}, ${timestamp})`,
      lastSeen: sql`greatest(${issues.lastSeen}, ${timestamp})`,
      status: Option.isSome(regression) ? "unresolved" : existing.status,
      level: sql`case when ${newer} then coalesce(${Option.getOrNull(input.level)}, ${issues.level}) else ${issues.level} end`,
      title: sql`case when ${newer} then ${input.title} else ${issues.title} end`,
      location: sql`case when ${newer} then coalesce(${Option.match(input.location, { onNone: () => null, onSome: (location) => JSON.stringify(location) })}::jsonb, ${issues.location}) else ${issues.location} end`,
      representativeEventId: sql`case when ${newer} then ${input.eventId} else ${issues.representativeEventId} end`,
    })
    .where(and(eq(issues.id, hash.issueId), eq(issues.projectId, input.projectId)))
    .pipe(atDatabase)
  if (Option.isSome(regression)) {
    yield* db
      .delete(groupResolutions)
      .where(eq(groupResolutions.issueId, hash.issueId))
      .pipe(atDatabase)
    yield* db
      .insert(issueActivities)
      .values({
        projectId: input.projectId,
        issueId: hash.issueId,
        actorId: null,
        previousStatus: "resolved",
        status: "unresolved",
      })
      .pipe(atDatabase)
  }
  const issueId = yield* Schema.decodeEffect(IssueIdSchema)(hash.issueId).pipe(atDecode)
  yield* recordIssueAction(db, {
    projectId: input.projectId,
    actorId: Option.none(),
    source: "ingest",
    action: {
      type: "event_counted",
      issueId,
      eventId: input.eventId,
      timestamp: input.timestamp,
    },
  })
  if (Option.isSome(regression))
    yield* recordIssueAction(db, {
      projectId: input.projectId,
      actorId: Option.none(),
      source: "ingest",
      action: {
        type: "issue_regressed",
        issueId,
        eventId: input.eventId,
        timestamp: input.timestamp,
        resolvedAt: regression.value,
      },
    })
  return { issueId, isNew: false }
})

export const recordIssueRelease = Effect.fn("issues.recordRelease")(function* (
  db: Queryable,
  input: {
    readonly issueId: string
    readonly releaseId: string
    readonly environment: string
    readonly timestamp: number
  },
) {
  const at = toDate(input.timestamp)
  yield* db
    .insert(groupReleases)
    .values({
      issueId: input.issueId,
      releaseId: input.releaseId,
      environment: input.environment,
      firstSeen: at,
      lastSeen: at,
    })
    .onConflictDoUpdate({
      target: [groupReleases.issueId, groupReleases.releaseId, groupReleases.environment],
      set: {
        firstSeen: sql`least(${groupReleases.firstSeen}, ${at})`,
        lastSeen: sql`greatest(${groupReleases.lastSeen}, ${at})`,
      },
    })
    .pipe(atDatabase)
})

export const forgetIssueReleases = Effect.fn("issues.forgetReleases")(function* (
  db: Queryable,
  releaseIds: readonly string[],
) {
  const removed = yield* db
    .delete(groupReleases)
    .where(inArray(groupReleases.releaseId, [...releaseIds]))
    .returning({ issueId: groupReleases.issueId })
    .pipe(atDatabase)
  return removed.length
})

export const listTagValues = Effect.fn("issues.tagValues")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  key: string,
  search: Option.Option<string>,
  limit: number,
) {
  const term = Option.getOrUndefined(search)
  const bounded = Math.max(1, Math.min(limit, 50))
  if (key === "environment") {
    const rows = yield* db
      .select({ value: events.environment, count: count() })
      .from(events)
      .where(
        and(
          eq(events.projectId, projectId),
          isNotNull(events.environment),
          term !== undefined && term !== ""
            ? sql`strpos(lower(${events.environment}), lower(${term})) > 0`
            : undefined,
        ),
      )
      .groupBy(events.environment)
      .orderBy(desc(count()), asc(events.environment))
      .limit(bounded)
    return {
      values: rows.flatMap((row) =>
        row.value === null ? [] : [{ value: row.value, count: row.count }],
      ),
    }
  }
  if (key === "assigned") {
    const rows = yield* db
      .select({ value: issues.assigneeId, count: count() })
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
      .orderBy(desc(count()), asc(issues.assigneeId))
      .limit(bounded)
    return {
      values: rows.flatMap((row) =>
        row.value === null ? [] : [{ value: row.value, count: row.count }],
      ),
    }
  }
  return { values: [] }
}, atDatabase)

const TAG_COLUMNS = [
  ["environment", "environment"],
  ["release", "release"],
  ["user", "user_key"],
  ["browser", "browser"],
  ["os", "os"],
  ["device", "device"],
  ["url", "url"],
  ["transaction", "transaction"],
  ["trace", "trace_id"],
  ["platform", "platform"],
  ["level", "level"],
  ["interface_type", "type"],
] as const

const tagOrder = (sort: IssueTagSort) => {
  const descending = sort.startsWith("-")
  const field = descending ? sort.slice(1) : sort
  const direction = descending ? desc : asc
  if (field === "value") return [direction(sql`value`)]
  if (field === "last_seen") return [direction(sql`max_timestamp`)]
  return [direction(sql`count`)]
}

export const listIssueTags = Effect.fn("issues.tags")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueTagsOptions,
) {
  const values = sql.join(
    TAG_COLUMNS.filter(([key]) =>
      Option.match(options.key, { onNone: () => true, onSome: (wanted) => wanted === key }),
    ).map(([key, column]) => sql`(${key}, ${sql.identifier(column)})`),
    sql`, `,
  )
  const term = Option.getOrUndefined(options.search)
  const { rows } = yield* db.execute<{
    key: string
    value: string
    count: number
    max_timestamp: Date
  }>(sql`
      select tag.key as key,
             tag.value as value,
             count(*)::int as count,
             max(${events.timestamp}) as max_timestamp
      from ${events}
      cross join lateral (values ${values}) as tag(key, value)
      where ${events.projectId} = ${projectId}
        and ${events.issueId} = ${issueId}
        and tag.value is not null
        and ${Option.match(options.environment, {
          onNone: () => sql`true`,
          onSome: (environment) => sql`${events.environment} = ${environment}`,
        })}
        and ${Option.match(options.start, {
          onNone: () => sql`true`,
          onSome: (start) => sql`${events.timestamp} >= ${toDate(start)}`,
        })}
        and ${Option.match(options.end, {
          onNone: () => sql`true`,
          onSome: (end) => sql`${events.timestamp} < ${toDate(end)}`,
        })}
        and ${term === undefined ? sql`true` : sql`strpos(lower(tag.value), lower(${term})) > 0`}
      group by tag.key, tag.value
      order by ${sql.join(tagOrder(options.sort), sql`, `)}, tag.key, tag.value
    `)
  const totalRows = yield* db
    .select({ value: count() })
    .from(events)
    .where(
      and(
        eq(events.projectId, projectId),
        eq(events.issueId, issueId),
        Option.match(options.environment, {
          onNone: () => undefined,
          onSome: (environment) => eq(events.environment, environment),
        }),
        Option.match(options.start, {
          onNone: () => undefined,
          onSome: (start) => gte(events.timestamp, toDate(start)),
        }),
        Option.match(options.end, {
          onNone: () => undefined,
          onSome: (end) => lt(events.timestamp, toDate(end)),
        }),
      ),
    )
  const grouped = new Map<string, { value: string; count: number; last_seen: number }[]>()
  for (const row of rows) {
    const bucket = grouped.get(row.key) ?? []
    bucket.push({
      value: row.value,
      count: row.count,
      last_seen: Math.floor(row.max_timestamp.getTime() / 1000),
    })
    grouped.set(row.key, bucket)
  }
  const tags = [...grouped.entries()].map(([key, items]) => {
    const sorted = items.slice(options.offset, options.offset + options.limit)
    return {
      key,
      total: items.reduce((sum, item) => sum + item.count, 0),
      values: sorted,
    }
  })
  return { tags, total: totalRows[0]?.value ?? 0 }
}, atDatabase)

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
    .pipe(atDatabase)
  return yield* Effect.forEach(rows, decodeSavedIssueView, { concurrency: 1 })
})

export const createSavedView = Effect.fn("issues.createView")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
  input: SavedIssueViewInput,
): Effect.fn.Return<SavedIssueView, IssueError> {
  const values = yield* encodeSavedIssueViewInsert({ projectId, ownerId, ...input }).pipe(atDecode)
  const rows = yield* db.insert(savedIssueViews).values(values).returning().pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new UnavailableError({ reason: "视图写入没有返回行" })
  return yield* decodeSavedIssueView(row)
})

export const updateSavedView = Effect.fn("issues.updateView")(function* (
  db: Queryable,
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
  input: SavedIssueViewInput,
): Effect.fn.Return<SavedIssueView, IssueError> {
  const values = yield* encodeSavedIssueViewUpdate(input).pipe(atDecode)
  const rows = yield* db
    .update(savedIssueViews)
    .set(values)
    .where(
      and(
        eq(savedIssueViews.id, viewId),
        eq(savedIssueViews.projectId, projectId),
        eq(savedIssueViews.ownerId, ownerId),
      ),
    )
    .returning()
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new NotFoundError()
  return yield* decodeSavedIssueView(row)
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
}, atDatabase)

const issueTarget = (projectId: ProjectId, issueId: IssueId) =>
  and(eq(issues.projectId, projectId), eq(issues.id, issueId))

const updateIssue = Effect.fn("issues.update")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  patch: {
    readonly priority?: IssuePriority
    readonly assigneeId?: Option.Option<string>
  },
) {
  const target = issueTarget(projectId, issueId)
  const current = yield* db
    .select({ priority: issues.priority, assigneeId: issues.assigneeId })
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  const previous = current[0]
  if (previous === undefined) return yield* new NotFoundError()
  const values = yield* encodeIssueUpdate(patch).pipe(atDecode)
  const rows = yield* db.update(issues).set(values).where(target).returning().pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new NotFoundError()
  return { previous, issue: yield* decodeIssue(row) }
})

export const getIssue = Effect.fn("issues.get")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueDetailOptions,
) {
  const rows = yield* db
    .select()
    .from(issues)
    .where(issueTarget(projectId, issueId))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new NotFoundError()
  const now = yield* DateTime.now
  const end = Option.getOrElse(options.end, () => DateTime.toEpochMillis(now) / 1000)
  const start = Option.getOrElse(options.start, () =>
    Math.max(0, end - DEFAULT_SEARCH_WINDOW_SECONDS),
  )
  const stats = yield* issueStats(
    db,
    events,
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
          onSome: ({ id, timestamp }) =>
            sql`(${issueActivities.createdAt}, ${issueActivities.id}) < (${new Date(timestamp)}, ${id}::uuid)`,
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
    .pipe(atDatabase)
  if (rows.length === 0) return yield* new NotFoundError()
  const selected = rows
    .flatMap(({ activity }) => (activity === null ? [] : [activity]))
    .slice(0, limit)
  const items = yield* Effect.forEach(selected, decodeStatusActivity, { concurrency: 1 })
  const last = items.at(-1)
  return {
    items,
    nextCursor:
      last !== undefined && rows.length > limit
        ? Option.some({ id: last.id, timestamp: last.timestamp * 1000 })
        : Option.none(),
  }
})

export const setIssuePriority = Effect.fn("issues.setPriority")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  priority: IssuePriority,
  actorId: string,
) {
  const { previous, issue } = yield* updateIssue(db, projectId, issueId, { priority })
  if (previous.priority !== priority)
    yield* recordIssueAction(db, {
      projectId,
      actorId: Option.some(actorId),
      source: "api",
      action: {
        type: "priority_changed",
        issueId,
        previousPriority: previous.priority,
        priority,
      },
    })
  return issue
})

export const setIssueAssignee = Effect.fn("issues.setAssignee")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  assigneeId: Option.Option<string>,
  actorId: string,
) {
  const { previous, issue } = yield* updateIssue(db, projectId, issueId, { assigneeId })
  const previousAssigneeId = Option.fromNullOr(previous.assigneeId)
  if (Option.getOrNull(previousAssigneeId) !== Option.getOrNull(assigneeId))
    yield* recordIssueAction(db, {
      projectId,
      actorId: Option.some(actorId),
      source: "api",
      action: { type: "assignee_changed", issueId, previousAssigneeId, assigneeId },
    })
  return issue
})

export const setIssueStatus = Effect.fn("issues.setStatus")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actorId: string,
  resolution: Option.Option<{
    readonly type: "in_next_release" | "in_release"
    readonly anchorAt: number
  }>,
) {
  const target = issueTarget(projectId, issueId)
  const current = yield* db.select().from(issues).where(target).for("update").pipe(atDatabase)
  const previous = current[0]
  if (previous === undefined) return yield* new NotFoundError()
  yield* Option.match(status === "resolved" ? resolution : Option.none(), {
    onNone: () =>
      db.delete(groupResolutions).where(eq(groupResolutions.issueId, issueId)).pipe(atDatabase),
    onSome: (value) =>
      db
        .insert(groupResolutions)
        .values({
          projectId,
          issueId,
          type: value.type,
          anchorAt: toDate(value.anchorAt),
          actorId,
        })
        .onConflictDoUpdate({
          target: groupResolutions.issueId,
          set: { type: value.type, anchorAt: toDate(value.anchorAt), actorId },
        })
        .pipe(atDatabase),
  })
  if (previous.status === status) return yield* decodeIssue(previous)
  const rows = yield* db.update(issues).set({ status }).where(target).returning().pipe(atDatabase)
  yield* db
    .insert(issueActivities)
    .values({ projectId, issueId, actorId, previousStatus: previous.status, status })
    .pipe(atDatabase)
  yield* recordIssueAction(db, {
    projectId,
    actorId: Option.some(actorId),
    source: "api",
    action: { type: "status_changed", issueId, previousStatus: previous.status, status },
  })
  return yield* decodeIssue(rows[0])
})

const DELETE_BATCH_SIZE = 1000

export const deleteIssue = Effect.fn("issues.delete")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  actorId: string,
) {
  yield* db
    .select({ hash: groupHashes.hash })
    .from(groupHashes)
    .where(and(eq(groupHashes.projectId, projectId), eq(groupHashes.issueId, issueId)))
    .for("update")
  const target = issueTarget(projectId, issueId)
  const current = yield* db.select({ id: issues.id }).from(issues).where(target).for("update")
  if (current.length === 0) return false
  for (;;) {
    const removed = yield* db
      .delete(events)
      .where(
        sql`ctid = any(array(select ctid from ${events} where ${events.projectId} = ${projectId} and ${events.issueId} = ${issueId} limit ${DELETE_BATCH_SIZE}))`,
      )
    if ((removed.rowCount ?? 0) < DELETE_BATCH_SIZE) break
  }
  yield* db.delete(issues).where(target)
  yield* recordIssueAction(db, {
    projectId,
    actorId: Option.some(actorId),
    source: "api",
    action: { type: "issue_deleted", issueId },
  })
  return true
}, atDatabase)
