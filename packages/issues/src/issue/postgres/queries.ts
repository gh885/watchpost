import { NotFoundError, UnavailableError } from "@watchpost/failure"
import {
  Db,
  type Queryable,
  atDatabase,
  atDecode,
  decodeRow,
  deleteInBatches,
  epochOfNullable,
  slicePage,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor } from "@watchpost/wire"
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm"
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core"
import { Effect, Option } from "effect"

import type { IssueAction } from "../../action-log/model.ts"
import { recordAction } from "../../action-log/postgres.ts"
import type { EventTable } from "../event-table.ts"
import {
  type IssueId,
  IssueIdSchema,
  type IssuePriority,
  type IssueStatus,
  type IssueTagSort,
  type SavedIssueViewInput,
} from "../model.ts"
import type {
  IssueDetailOptions,
  IssueReleaseInput,
  IssueTagsOptions,
  RecordInput,
} from "../service.ts"
import {
  decodeGroupHash,
  decodeSavedIssueView,
  decodeSavedIssueViews,
  decodeStatusActivities,
  encodeIssueInsert,
  encodeIssueUpdate,
  encodeSavedIssueViewInsert,
  encodeSavedIssueViewUpdate,
  groupHashes,
  groupReleases,
  groupResolutions,
  issueActivities,
  issueProjection,
  issues,
  savedIssueViewProjection,
  savedIssueViews,
} from "../tables.ts"
import { issueStats, resolveWindow, withIssueStats } from "./list/metrics.ts"

const REGRESSION_GRACE_SECONDS = 5
const DELETE_BATCH_SIZE = 1000

const decodeIssueId = decodeRow(IssueIdSchema)

const recordApiAction = (
  db: Queryable,
  projectId: ProjectId,
  actorId: string,
  action: IssueAction,
) => recordAction(db, { projectId, actorId: Option.some(actorId), source: "api", action })

const issueTarget = (projectId: ProjectId, issueId: IssueId) =>
  and(eq(issues.projectId, projectId), eq(issues.id, issueId))

const savedViewTarget = (projectId: ProjectId, ownerId: string, viewId: string) =>
  and(
    eq(savedIssueViews.id, viewId),
    eq(savedIssueViews.projectId, projectId),
    eq(savedIssueViews.ownerId, ownerId),
  )

const clearResolution = (db: Queryable, issueId: string) =>
  db.delete(groupResolutions).where(eq(groupResolutions.issueId, issueId)).pipe(atDatabase)

const insertActivity = (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
  actorId: string | null,
  previousStatus: IssueStatus,
  status: IssueStatus,
) =>
  db
    .insert(issueActivities)
    .values({ projectId, issueId, actorId, previousStatus, status })
    .pipe(atDatabase)

const isRegression = Effect.fn("issues.isRegression")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
  eventTimestamp: Date,
  existing: { readonly status: IssueStatus; readonly lastSeen: Date },
  release: Option.Option<{ readonly createdAt: number }>,
) {
  if (existing.status !== "resolved") return Option.none<number>()
  const [anchorRow] = yield* db
    .select({ anchorAt: groupResolutions.anchorAt })
    .from(groupResolutions)
    .where(and(eq(groupResolutions.projectId, projectId), eq(groupResolutions.issueId, issueId)))
    .limit(1)
    .pipe(atDatabase)
  if (
    anchorRow !== undefined &&
    (Option.isNone(release) || release.value.createdAt * 1000 <= anchorRow.anchorAt.getTime())
  ) {
    return Option.none<number>()
  }
  const [resolvedRow] = yield* db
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
  const resolvedAt = resolvedRow?.at ?? 0
  const lastSeen = existing.lastSeen.getTime() / 1000
  const boundary = resolvedAt > 0 ? resolvedAt : lastSeen
  return Math.max(eventTimestamp.getTime() / 1000, lastSeen) - REGRESSION_GRACE_SECONDS > boundary
    ? Option.some(boundary)
    : Option.none()
})

const recordExistingIssue = Effect.fn("issues.recordExisting")(function* (
  db: Queryable,
  rawIssueId: string,
  input: RecordInput,
) {
  const timestamp = toDate(input.timestamp)
  const newer = sql`${timestamp} >= ${issues.lastSeen}`
  const target = and(eq(issues.id, rawIssueId), eq(issues.projectId, input.projectId))
  const [existing] = yield* db
    .select({ status: issues.status, lastSeen: issues.lastSeen })
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  if (existing === undefined) return yield* new UnavailableError({ reason: "Issue 已被删除" })
  const regression = yield* isRegression(
    db,
    input.projectId,
    rawIssueId,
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
      location: sql`case when ${newer} then coalesce(${Option.getOrNull(Option.map(input.location, (loc) => JSON.stringify(loc)))}::jsonb, ${issues.location}) else ${issues.location} end`,
      representativeEventId: sql`case when ${newer} then ${input.eventId} else ${issues.representativeEventId} end`,
    })
    .where(target)
    .pipe(atDatabase)
  if (Option.isSome(regression)) {
    yield* clearResolution(db, rawIssueId)
    yield* insertActivity(db, input.projectId, rawIssueId, null, "resolved", "unresolved")
  }
  const issueId = yield* decodeIssueId(rawIssueId)
  return {
    issueId,
    followUp: Option.isSome(regression)
      ? ({
          type: "issue_regressed",
          issueId,
          eventId: input.eventId,
          timestamp: input.timestamp,
          resolvedAt: regression.value,
        } satisfies IssueAction)
      : undefined,
  }
})

export const recordIssue = Effect.fn("IssueStore.record")(function* (input: RecordInput) {
  const db = yield* Db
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
  const [locked] = yield* db
    .select()
    .from(groupHashes)
    .where(identity)
    .for("update")
    .pipe(atDatabase)
  if (locked === undefined) return yield* new UnavailableError({ reason: "指纹锁定失败" })
  const hash = yield* decodeGroupHash(locked)

  let issueId: IssueId
  let isNew: boolean
  let followUp: IssueAction | undefined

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
    const [row] = yield* db
      .insert(issues)
      .values(values)
      .returning({ id: issues.id })
      .pipe(atDatabase)
    if (row === undefined) return yield* new UnavailableError({ reason: "Issue 写入没有返回行" })
    yield* db.update(groupHashes).set({ issueId: row.id }).where(identity).pipe(atDatabase)
    issueId = yield* decodeIssueId(row.id)
    isNew = true
    followUp = {
      type: "issue_created",
      issueId,
      eventId: input.eventId,
      timestamp: input.timestamp,
    }
  } else {
    const result = yield* recordExistingIssue(db, hash.issueId, input)
    issueId = result.issueId
    isNew = false
    followUp = result.followUp
  }

  const ingest = (action: IssueAction) =>
    recordAction(db, {
      projectId: input.projectId,
      actorId: Option.none(),
      source: "ingest",
      action,
    })
  yield* ingest({
    type: "event_counted",
    issueId,
    eventId: input.eventId,
    timestamp: input.timestamp,
  })
  if (followUp !== undefined) yield* ingest(followUp)
  return { issueId, isNew }
})

export const recordIssueRelease = Effect.fn("IssueStore.recordRelease")(function* (
  input: IssueReleaseInput,
) {
  const at = toDate(input.timestamp)
  yield* (yield* Db)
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

export const forgetIssueReleases = Effect.fn("IssueStore.forgetReleases")(function* (
  releaseIds: readonly string[],
) {
  if (releaseIds.length === 0) return 0
  const removed = yield* (yield* Db)
    .delete(groupReleases)
    .where(inArray(groupReleases.releaseId, [...releaseIds]))
    .returning({ issueId: groupReleases.issueId })
    .pipe(atDatabase)
  return removed.length
})

export const listTagValues = Effect.fn("IssueStore.tagValues")(function* (
  events: EventTable,
  projectId: ProjectId,
  key: string,
  search: Option.Option<string>,
  limit: number,
) {
  const sources = new Map<string, readonly [PgTable, AnyPgColumn, AnyPgColumn]>([
    ["environment", [events, events.projectId, events.environment]],
    ["assigned", [issues, issues.projectId, issues.assigneeId]],
  ])
  const source = sources.get(key)
  if (source === undefined) return { values: [] }
  const [table, projectCol, valueCol] = source
  const term = Option.getOrUndefined(search)
  const rows = yield* (yield* Db)
    .select({ value: sql<string | null>`${valueCol}`, count: count() })
    .from(table)
    .where(
      and(
        eq(projectCol, projectId),
        isNotNull(valueCol),
        term !== undefined && term !== ""
          ? sql`strpos(lower(${valueCol}), lower(${term})) > 0`
          : undefined,
      ),
    )
    .groupBy(valueCol)
    .orderBy(desc(count()), asc(valueCol))
    .limit(Math.max(1, Math.min(limit, 50)))
    .pipe(atDatabase)
  return {
    values: rows.flatMap((row) =>
      row.value === null ? [] : [{ value: row.value, count: row.count }],
    ),
  }
})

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
  const column =
    field === "value" ? sql`value` : field === "last_seen" ? sql`max_timestamp` : sql`count`
  return (descending ? desc : asc)(column)
}

export const listIssueTags = Effect.fn("IssueStore.tags")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueTagsOptions,
) {
  const db = yield* Db
  const values = sql.join(
    TAG_COLUMNS.filter(([key]) => Option.isNone(options.key) || options.key.value === key).map(
      ([key, column]) => sql`(${key}, ${sql.identifier(column)})`,
    ),
    sql`, `,
  )
  const whereFilters = and(
    eq(events.projectId, projectId),
    eq(events.issueId, issueId),
    whenSome(options.environment, (env) => eq(events.environment, env)),
    whenSome(options.start, (start) => gte(events.timestamp, toDate(start))),
    whenSome(options.end, (end) => lt(events.timestamp, toDate(end))),
  )
  const { rows } = yield* db
    .execute<{ key: string; value: string; count: number; max_timestamp: Date }>(sql`
      select tag.key as key,
             tag.value as value,
             count(*)::int as count,
             max(${events.timestamp}) as max_timestamp
      from ${events}
      cross join lateral (values ${values}) as tag(key, value)
      where ${whereFilters}
        and tag.value is not null
        and ${Option.match(options.search, {
          onNone: () => sql`true`,
          onSome: (term) => sql`strpos(lower(tag.value), lower(${term})) > 0`,
        })}
      group by tag.key, tag.value
      order by ${tagOrder(options.sort)}, tag.key, tag.value
    `)
    .pipe(atDatabase)
  const [totalRow] = yield* db
    .select({ value: count() })
    .from(events)
    .where(whereFilters)
    .pipe(atDatabase)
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
  return {
    tags: [...grouped.entries()].map(([key, items]) => ({
      key,
      total: items.reduce((sum, item) => sum + item.count, 0),
      values: items.slice(options.offset, options.offset + options.limit),
    })),
    total: totalRow?.value ?? 0,
  }
})

export const listSavedViews = Effect.fn("IssueStore.listViews")(function* (
  projectId: ProjectId,
  ownerId: string,
) {
  return yield* (yield* Db)
    .select(savedIssueViewProjection)
    .from(savedIssueViews)
    .where(and(eq(savedIssueViews.projectId, projectId), eq(savedIssueViews.ownerId, ownerId)))
    .orderBy(asc(savedIssueViews.createdAt), asc(savedIssueViews.id))
    .pipe(atDatabase, Effect.flatMap(decodeSavedIssueViews))
})

export const createSavedView = Effect.fn("IssueStore.createView")(function* (
  projectId: ProjectId,
  ownerId: string,
  input: SavedIssueViewInput,
) {
  const values = yield* encodeSavedIssueViewInsert({ projectId, ownerId, ...input }).pipe(atDecode)
  const [row] = yield* (yield* Db)
    .insert(savedIssueViews)
    .values(values)
    .returning(savedIssueViewProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new UnavailableError({ reason: "视图写入没有返回行" })
  return yield* decodeSavedIssueView(row)
})

export const updateSavedView = Effect.fn("IssueStore.updateView")(function* (
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
  input: SavedIssueViewInput,
) {
  const values = yield* encodeSavedIssueViewUpdate(input).pipe(atDecode)
  const [row] = yield* (yield* Db)
    .update(savedIssueViews)
    .set(values)
    .where(savedViewTarget(projectId, ownerId, viewId))
    .returning(savedIssueViewProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return yield* decodeSavedIssueView(row)
})

export const deleteSavedView = Effect.fn("IssueStore.deleteView")(function* (
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
) {
  const rows = yield* (yield* Db)
    .delete(savedIssueViews)
    .where(savedViewTarget(projectId, ownerId, viewId))
    .returning({ id: savedIssueViews.id })
    .pipe(atDatabase)
  return { deleted: rows.length > 0 }
})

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
  const [previous] = yield* db
    .select({ priority: issues.priority, assigneeId: issues.assigneeId })
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  if (previous === undefined) return yield* new NotFoundError()
  const values = yield* encodeIssueUpdate(patch).pipe(atDecode)
  const [row] = yield* db
    .update(issues)
    .set(values)
    .where(target)
    .returning(issueProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return { previous, issue: yield* withIssueStats(row) }
})

export const getIssue = Effect.fn("IssueStore.get")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueDetailOptions,
) {
  const db = yield* Db
  const [row] = yield* db
    .select(issueProjection)
    .from(issues)
    .where(issueTarget(projectId, issueId))
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  const window = yield* resolveWindow(options, false)
  const stats = yield* issueStats(
    db,
    events,
    projectId,
    [issueId],
    Option.getOrElse(options.trend, () => "auto" as const),
    window,
    Option.toArray(options.environment),
    options.release,
  )
  return yield* withIssueStats(row, stats.get(issueId))
})

export const listStatusActivity = Effect.fn("IssueStore.listStatusActivity")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  limit: number,
  cursor: Option.Option<Cursor>,
) {
  const db = yield* Db
  const page = db
    .select()
    .from(issueActivities)
    .where(
      and(
        eq(issueActivities.projectId, projectId),
        eq(issueActivities.issueId, issueId),
        whenSome(
          cursor,
          ({ id, timestamp }) =>
            sql`(${issueActivities.createdAt}, ${issueActivities.id}) < (${new Date(timestamp)}, ${id}::uuid)`,
        ),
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
        timestamp: epochOfNullable(page.createdAt),
        cursorAt: page.createdAt,
      },
    })
    .from(issues)
    .leftJoinLateral(page, sql`true`)
    .where(issueTarget(projectId, issueId))
    .orderBy(desc(page.createdAt), desc(page.id))
    .pipe(atDatabase)
  if (rows.length === 0) return yield* new NotFoundError()
  const activities = rows.flatMap(({ activity }) => (activity === null ? [] : [activity]))
  const sliced = slicePage(activities, limit, (row) => ({
    id: row.id,
    timestamp: row.cursorAt.getTime(),
  }))
  return { items: yield* decodeStatusActivities(sliced.items), nextCursor: sliced.nextCursor }
})

export const setIssuePriority = Effect.fn("IssueStore.setPriority")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  priority: IssuePriority,
  actorId: string,
) {
  const db = yield* Db
  const { previous, issue } = yield* updateIssue(db, projectId, issueId, { priority })
  if (previous.priority !== priority) {
    yield* recordApiAction(db, projectId, actorId, {
      type: "priority_changed",
      issueId,
      previousPriority: previous.priority,
      priority,
    })
  }
  return issue
})

export const setIssueAssignee = Effect.fn("IssueStore.setAssignee")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  assigneeId: Option.Option<string>,
  actorId: string,
) {
  const db = yield* Db
  const { previous, issue } = yield* updateIssue(db, projectId, issueId, { assigneeId })
  const previousAssigneeId = Option.fromNullOr(previous.assigneeId)
  if (Option.getOrNull(previousAssigneeId) !== Option.getOrNull(assigneeId)) {
    yield* recordApiAction(db, projectId, actorId, {
      type: "assignee_changed",
      issueId,
      previousAssigneeId,
      assigneeId,
    })
  }
  return issue
})

export const setIssueStatus = Effect.fn("IssueStore.setStatus")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actorId: string,
  resolution: Option.Option<{
    readonly type: "in_next_release" | "in_release"
    readonly anchorAt: number
  }>,
) {
  const db = yield* Db
  const target = issueTarget(projectId, issueId)
  const [previous] = yield* db
    .select(issueProjection)
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  if (previous === undefined) return yield* new NotFoundError()
  const nextResolution = status === "resolved" ? resolution : Option.none()
  if (Option.isNone(nextResolution)) {
    yield* clearResolution(db, issueId)
  } else {
    const { type, anchorAt } = nextResolution.value
    const anchor = toDate(anchorAt)
    yield* db
      .insert(groupResolutions)
      .values({ projectId, issueId, type, anchorAt: anchor, actorId })
      .onConflictDoUpdate({
        target: groupResolutions.issueId,
        set: { type, anchorAt: anchor, actorId },
      })
      .pipe(atDatabase)
  }
  if (previous.status === status) return yield* withIssueStats(previous)
  const [row] = yield* db
    .update(issues)
    .set({ status })
    .where(target)
    .returning(issueProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  yield* insertActivity(db, projectId, issueId, actorId, previous.status, status)
  yield* recordApiAction(db, projectId, actorId, {
    type: "status_changed",
    issueId,
    previousStatus: previous.status,
    status,
  })
  return yield* withIssueStats(row)
})

export const deleteIssue = Effect.fn("IssueStore.delete")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  actorId: string,
) {
  const db = yield* Db
  yield* db
    .select({ hash: groupHashes.hash })
    .from(groupHashes)
    .where(and(eq(groupHashes.projectId, projectId), eq(groupHashes.issueId, issueId)))
    .for("update")
    .pipe(atDatabase)
  const target = issueTarget(projectId, issueId)
  const current = yield* db
    .select({ id: issues.id })
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  if (current.length === 0) return false
  yield* deleteInBatches(
    db,
    events,
    sql`${events.projectId} = ${projectId} and ${events.issueId} = ${issueId}`,
    DELETE_BATCH_SIZE,
  )
  yield* db.delete(issues).where(target).pipe(atDatabase)
  yield* recordApiAction(db, projectId, actorId, { type: "issue_deleted", issueId })
  return true
})
