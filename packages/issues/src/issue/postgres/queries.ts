import { LevelSchema, LocationSchema } from "@watchpost/events/interfaces"
import { CorruptError, InvalidError, NotFoundError, UnavailableError } from "@watchpost/failure"
import {
  Db,
  type Queryable,
  atDatabase,
  atDecode,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  msCursorBefore,
  msCursorEpoch,
  msTruncated,
  slicePage,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  sql,
  type SQLWrapper,
} from "drizzle-orm"
import { Array, DateTime, Effect, Option, Schema } from "effect"

import type { IssueAction } from "../../action-log/model.ts"
import { recordAction } from "../../action-log/postgres.ts"
import { issueActionLog } from "../../action-log/tables.ts"
import { eventTagColumn, eventTagColumnNames, type EventTable } from "../event-table.ts"
import {
  type IssueCategory,
  type IssueId,
  IssueIdSchema,
  type IssueIgnoreState,
  type IssuePriority,
  MergedIssueSchema,
  type IssueStatus,
  type IssueTagSort,
  type SavedIssueViewInput,
} from "../model.ts"
import type {
  IssueDetailOptions,
  IssueIgnoreInput,
  IssueReleaseInput,
  IssueTagsOptions,
  ListOccurrencesOptions,
  RecordInput,
  RecordOccurrenceInput,
} from "../service.ts"
import {
  decodeGroupHash,
  decodeIssueOccurrences,
  decodeSavedIssueView,
  decodeSavedIssueViews,
  encodeIssueInsert,
  encodeIssueOccurrenceInsert,
  encodeIssueUpdate,
  encodeSavedIssueViewInsert,
  encodeSavedIssueViewUpdate,
  groupHashes,
  groupReleases,
  groupResolutions,
  issueMerges,
  issueOccurrenceProjection,
  issueOccurrences,
  issueProjection,
  issueRedirects,
  issues,
  savedIssueViewProjection,
  savedIssueViews,
} from "../tables.ts"
import { issueStats, latestOccurrences, resolveWindow, withIssueStats } from "./list/metrics.ts"

const REGRESSION_GRACE_SECONDS = 5
const DELETE_BATCH_SIZE = 1000

const decodeIssueId = decodeRow(IssueIdSchema)
const decodeProjectId = decodeRow(ProjectIdSchema)

const recordApiAction = (
  db: Queryable,
  projectId: ProjectId,
  actorId: string,
  action: IssueAction,
) =>
  recordAction(db, {
    projectId,
    actorId: Option.some(actorId),
    source: "api",
    action,
    idempotencyKey: Option.none(),
  })

const ingestActionKey = (action: IssueAction): Option.Option<string> => {
  switch (action.type) {
    case "event_counted":
      return Option.some(`event_counted:${action.issueId}:${action.eventId}`)
    case "issue_created":
      return Option.some(`issue_created:${action.issueId}`)
    case "issue_regressed":
      return Option.some(`issue_regressed:${action.issueId}:${action.eventId}`)
    case "status_changed":
    case "priority_changed":
    case "assignee_changed":
    case "issue_deleted":
    case "issues_merged":
    case "issues_unmerged":
      return Option.none()
  }
  return Option.none()
}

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
      at: sql<number>`coalesce(extract(epoch from max(${issueActionLog.occurredAt})), 0)`.mapWith(
        Number,
      ),
    })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.projectId, projectId),
        eq(issueActionLog.issueId, issueId),
        eq(issueActionLog.type, "status_changed"),
        sql`${issueActionLog.data} ->> 'status' = ${"resolved"}`,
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

const clearedIgnore = {
  ignoreUntil: null,
  ignoreCount: null,
  ignoreWindow: null,
  ignoreUserCount: null,
  ignoreUserWindow: null,
  ignoreState: null,
} as const

const emptyIgnoreInput: IssueIgnoreInput = {
  duration: Option.none(),
  count: Option.none(),
  window: Option.none(),
  userCount: Option.none(),
  userWindow: Option.none(),
}

type ExistingIgnore = {
  readonly issueCategory: IssueCategory
  readonly status: IssueStatus
  readonly lastSeen: Date
  readonly count: number
  readonly ignoreUntil: Date | null
  readonly ignoreCount: number | null
  readonly ignoreWindow: number | null
  readonly ignoreUserCount: number | null
  readonly ignoreUserWindow: number | null
  readonly ignoreState: IssueIgnoreState | null
}

type IgnoreEventContext = {
  readonly db: Queryable
  readonly events: EventTable
  readonly projectId: ProjectId
  readonly issueId: string
  readonly existing: ExistingIgnore
  readonly input: RecordInput
  readonly nowSeconds: number
}

const ignoreSourceOf = (context: IgnoreEventContext) =>
  context.existing.issueCategory === "performance" ? issueOccurrences : context.events

const countConditionExpiredOnEvent = Effect.fnUntraced(function* (
  context: IgnoreEventContext,
  nextCount: number,
) {
  const { db, projectId, issueId, existing, input, nowSeconds } = context
  if (existing.ignoreCount === null) return false
  if (existing.ignoreWindow !== null) {
    const source = ignoreSourceOf(context)
    const start = nowSeconds - existing.ignoreWindow * 60
    const [row] = yield* db
      .select({ value: count() })
      .from(source)
      .where(
        and(
          eq(source.projectId, projectId),
          eq(source.issueId, issueId),
          gte(source.timestamp, toDate(start)),
        ),
      )
      .pipe(atDatabase)
    const current = input.timestamp >= start ? 1 : 0
    return (row?.value ?? 0) + current >= existing.ignoreCount
  }
  const baseline = existing.ignoreState?.timesSeen ?? existing.count
  return nextCount - baseline >= existing.ignoreCount
})

const userConditionExpiredOnEvent = Effect.fnUntraced(function* (context: IgnoreEventContext) {
  const { db, projectId, issueId, existing, input, nowSeconds } = context
  if (existing.ignoreUserCount === null) return false
  const source = ignoreSourceOf(context)
  const window = existing.ignoreUserWindow
  const start = window === null ? undefined : nowSeconds - window * 60
  const currentUser = Option.getOrNull(input.userKey)
  const includeCurrent = currentUser !== null && (start === undefined || input.timestamp >= start)
  const condition = and(
    eq(source.projectId, projectId),
    eq(source.issueId, issueId),
    start === undefined ? undefined : gte(source.timestamp, toDate(start)),
  )
  const currentSeen =
    currentUser === null
      ? sql<boolean>`false`
      : sql<boolean>`coalesce(bool_or(${source.userKey} = ${currentUser}), false)`
  const [row] = yield* db
    .select({ value: countDistinct(source.userKey), hasCurrent: currentSeen })
    .from(source)
    .where(condition)
    .pipe(atDatabase)
  const total = (row?.value ?? 0) + (includeCurrent && row?.hasCurrent !== true ? 1 : 0)
  const threshold =
    window === null
      ? (existing.ignoreState?.usersSeen ?? 0) + existing.ignoreUserCount
      : existing.ignoreUserCount
  return total >= threshold
})

const ignoreExpiredOnEvent = Effect.fnUntraced(function* (
  context: IgnoreEventContext,
  nextCount: number,
) {
  const { existing, nowSeconds } = context
  if (existing.status !== "ignored") return false
  const hasCondition =
    existing.ignoreUntil !== null ||
    existing.ignoreCount !== null ||
    existing.ignoreUserCount !== null
  if (!hasCondition) return false
  if (existing.ignoreUntil !== null && existing.ignoreUntil.getTime() <= nowSeconds * 1000) {
    return true
  }
  if (yield* countConditionExpiredOnEvent(context, nextCount)) return true
  return yield* userConditionExpiredOnEvent(context)
})

const recordExistingIssue = Effect.fn("issues.recordExisting")(function* (
  db: Queryable,
  events: EventTable,
  rawIssueId: string,
  input: RecordInput,
) {
  const timestamp = toDate(input.timestamp)
  const newer = sql`${timestamp} >= ${issues.lastSeen}`
  const target = and(eq(issues.id, rawIssueId), eq(issues.projectId, input.projectId))
  const [existing] = yield* db
    .select({
      issueCategory: issues.issueCategory,
      status: issues.status,
      lastSeen: issues.lastSeen,
      count: issues.count,
      ignoreUntil: issues.ignoreUntil,
      ignoreCount: issues.ignoreCount,
      ignoreWindow: issues.ignoreWindow,
      ignoreUserCount: issues.ignoreUserCount,
      ignoreUserWindow: issues.ignoreUserWindow,
      ignoreState: issues.ignoreState,
    })
    .from(issues)
    .where(target)
    .for("update")
    .pipe(atDatabase)
  if (existing === undefined) return yield* new UnavailableError({ reason: "Issue 已被删除" })
  const issueId = yield* decodeIssueId(rawIssueId)
  const nowSeconds = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const regression = yield* isRegression(
    db,
    input.projectId,
    rawIssueId,
    timestamp,
    existing,
    input.release,
  )
  const ignoredExpired =
    Option.isNone(regression) &&
    (yield* ignoreExpiredOnEvent(
      {
        db,
        events,
        projectId: input.projectId,
        issueId: rawIssueId,
        existing,
        input,
        nowSeconds,
      },
      existing.count + 1,
    ))
  const reopen = Option.isSome(regression) || ignoredExpired
  yield* db
    .update(issues)
    .set({
      count: sql`${issues.count} + 1`,
      firstSeen: sql`least(${issues.firstSeen}, ${timestamp})`,
      lastSeen: sql`greatest(${issues.lastSeen}, ${timestamp})`,
      status: reopen ? "unresolved" : existing.status,
      ...(ignoredExpired ? clearedIgnore : {}),
      level: sql`case when ${newer} then coalesce(${Option.getOrNull(input.level)}, ${issues.level}) else ${issues.level} end`,
      title: sql`case when ${newer} then ${input.title} else ${issues.title} end`,
      location: sql`case when ${newer} then coalesce(${Option.getOrNull(Option.map(input.location, (loc) => JSON.stringify(loc)))}::jsonb, ${issues.location}) else ${issues.location} end`,
      representativeEventId: sql`case when ${newer} then ${input.eventId} else ${issues.representativeEventId} end`,
    })
    .where(target)
    .pipe(atDatabase)
  if (Option.isSome(regression)) {
    yield* clearResolution(db, rawIssueId)
  }
  const followUp: IssueAction | undefined = Option.isSome(regression)
    ? {
        type: "issue_regressed",
        issueId,
        eventId: input.eventId,
        timestamp: input.timestamp,
        resolvedAt: regression.value,
      }
    : ignoredExpired
      ? {
          type: "status_changed",
          issueId,
          previousStatus: "ignored",
          status: "unresolved",
        }
      : undefined
  return { issueId, followUp }
})

export const recordIssue = Effect.fn("IssueStore.record")(function* (
  events: EventTable,
  input: RecordInput,
) {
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
      issueCategory: input.issueCategory ?? "error",
      issueType: input.issueType ?? "error",
      title: input.title,
      location: input.location,
      level: input.level,
      ignoreState: Option.none(),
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
    const result = yield* recordExistingIssue(db, events, hash.issueId, input)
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
      idempotencyKey: ingestActionKey(action),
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

export const recordIssueOccurrence = Effect.fn("IssueStore.recordOccurrence")(function* (
  input: RecordOccurrenceInput,
) {
  const db = yield* Db
  const values = yield* encodeIssueOccurrenceInsert({
    projectId: input.projectId,
    issueId: input.issueId,
    eventId: input.eventId,
    traceId: input.traceId,
    issueType: input.issueType,
    subtitle: input.subtitle,
    evidenceData: input.evidenceData,
    evidenceDisplay: [...input.evidenceDisplay],
    environment: input.environment,
    release: input.release,
    userKey: input.userKey,
    timestamp: input.timestamp,
    receivedAt: input.receivedAt,
  }).pipe(atDecode)
  const inserted = yield* db
    .insert(issueOccurrences)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: issueOccurrences.id })
    .pipe(atDatabase)
  return inserted.length > 0
})

export const listIssueOccurrences = Effect.fn("IssueStore.listOccurrences")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  options: ListOccurrencesOptions,
) {
  const db = yield* Db
  const rows = yield* db
    .select({
      occurrence: issueOccurrenceProjection,
      cursorAt: msCursorEpoch(issueOccurrences.timestamp),
    })
    .from(issueOccurrences)
    .where(
      and(
        eq(issueOccurrences.projectId, projectId),
        eq(issueOccurrences.issueId, issueId),
        whenSome(options.environment, (env) => eq(issueOccurrences.environment, env)),
        whenSome(options.release, (rel) => eq(issueOccurrences.release, rel)),
        whenSome(options.start, (start) => gte(issueOccurrences.timestamp, toDate(start))),
        whenSome(options.end, (end) => lt(issueOccurrences.timestamp, toDate(end))),
        whenSome(options.cursor, (cursor) =>
          msCursorBefore(
            issueOccurrences.timestamp,
            issueOccurrences.id,
            cursor.timestamp,
            cursor.id,
          ),
        ),
      ),
    )
    .orderBy(desc(msTruncated(issueOccurrences.timestamp)), desc(issueOccurrences.id))
    .limit(options.limit + 1)
    .pipe(atDatabase)
  const page = slicePage(rows, options.limit, (row) => ({
    timestamp: row.cursorAt,
    id: row.occurrence.id,
  }))
  return {
    items: yield* decodeIssueOccurrences(page.items.map((row) => row.occurrence)),
    nextCursor: page.nextCursor,
  }
})

export const pruneIssueOccurrences = Effect.fn("IssueStore.pruneOccurrences")(function* (
  before: Date,
  batchSize: number,
) {
  return yield* deleteInBatches(
    yield* Db,
    issueOccurrences,
    lt(issueOccurrences.receivedAt, before),
    batchSize,
  )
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

const tagValueRows = (
  rows: readonly { readonly value: string | null; readonly count: number }[],
) => ({
  values: rows.flatMap((row) =>
    row.value === null ? [] : [{ value: row.value, count: row.count }],
  ),
})

const tagValueSearch = (value: SQLWrapper, term: string | undefined): SQLWrapper | undefined =>
  term !== undefined && term !== "" ? sql`strpos(lower(${value}), lower(${term})) > 0` : undefined

export const listTagValues = Effect.fn("IssueStore.tagValues")(function* (
  events: EventTable,
  projectId: ProjectId,
  key: string,
  search: Option.Option<string>,
  limit: number,
) {
  const db = yield* Db
  const term = Option.getOrUndefined(search)
  const max = Math.max(1, Math.min(limit, 50))
  const keyName = key.toLowerCase()
  if (keyName === "assigned") {
    const rows = yield* db
      .select({ value: sql<string | null>`${issues.assigneeId}`, count: count() })
      .from(issues)
      .where(
        and(
          eq(issues.projectId, projectId),
          isNotNull(issues.assigneeId),
          tagValueSearch(issues.assigneeId, term),
        ),
      )
      .groupBy(issues.assigneeId)
      .orderBy(desc(count()), asc(issues.assigneeId))
      .limit(max)
      .pipe(atDatabase)
    return tagValueRows(rows)
  }
  const column = eventTagColumn(events, keyName)
  if (column !== undefined) {
    const rows = yield* db
      .select({ value: sql<string | null>`${column}`, count: count() })
      .from(events)
      .where(
        and(
          eq(events.projectId, projectId),
          isNotNull(column),
          sql`${column} <> ''`,
          tagValueSearch(column, term),
        ),
      )
      .groupBy(column)
      .orderBy(desc(count()), asc(column))
      .limit(max)
      .pipe(atDatabase)
    return tagValueRows(rows)
  }
  const valueExpr = sql<string | null>`${events.tags} ->> ${keyName}`
  const rows = yield* db
    .select({ value: valueExpr.as("tag_value"), count: count() })
    .from(events)
    .where(
      and(
        eq(events.projectId, projectId),
        sql`jsonb_exists(${events.tags}, ${keyName})`,
        sql`${valueExpr} <> ''`,
        tagValueSearch(valueExpr, term),
      ),
    )
    .groupBy(sql`"tag_value"`)
    .orderBy(desc(count()), asc(sql`"tag_value"`))
    .limit(max)
    .pipe(atDatabase)
  return tagValueRows(rows)
})

export const listTagKeys = Effect.fn("IssueStore.tagKeys")(function* (
  events: EventTable,
  projectId: ProjectId,
  search: Option.Option<string>,
  limit: number,
) {
  const term = Option.getOrUndefined(search)
  const max = Math.max(1, Math.min(limit, 50))
  const { rows } = yield* (yield* Db)
    .execute<{ value: string; count: number }>(sql`
      select tag_key as value, count(*)::int as count
      from ${events}
      cross join lateral jsonb_object_keys(${events.tags}) as tag_key
      where ${events.projectId} = ${projectId}
        and ${term !== undefined && term !== "" ? sql`strpos(lower(tag_key), lower(${term})) > 0` : sql`true`}
      group by tag_key
      order by count(*) desc, tag_key asc
      limit ${max}
    `)
    .pipe(atDatabase)
  return { keys: rows.map((row) => ({ value: row.value, count: row.count })) }
})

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
  const matchedColumns = eventTagColumnNames(events).filter(
    ([key]) => Option.isNone(options.key) || options.key.value === key,
  )
  const whereFilters = and(
    eq(events.projectId, projectId),
    eq(events.issueId, issueId),
    whenSome(options.environment, (env) => eq(events.environment, env)),
    whenSome(options.start, (start) => gte(events.timestamp, toDate(start))),
    whenSome(options.end, (end) => lt(events.timestamp, toDate(end))),
  )
  const searchFilter = Option.match(options.search, {
    onNone: () => sql`true`,
    onSome: (term) => sql`strpos(lower(tag.value), lower(${term})) > 0`,
  })
  const query =
    matchedColumns.length > 0
      ? sql`
          select tag.key as key,
                 tag.value as value,
                 count(*)::int as count,
                 max(${events.timestamp}) as max_timestamp
          from ${events}
          cross join lateral (values ${sql.join(
            matchedColumns.map(([key, column]) => sql`(${key}, ${sql.identifier(column)})`),
            sql`, `,
          )}) as tag(key, value)
          where ${whereFilters}
            and tag.value is not null
            and ${searchFilter}
          group by tag.key, tag.value
          order by ${tagOrder(options.sort)}, tag.key, tag.value
        `
      : sql`
          select ${Option.getOrElse(options.key, () => "")} as key,
                 tag.value as value,
                 count(*)::int as count,
                 max(${events.timestamp}) as max_timestamp
          from ${events}
          cross join lateral (values (${events.tags} ->> ${Option.getOrElse(options.key, () => "")})) as tag(value)
          where ${whereFilters}
            and jsonb_exists(${events.tags}, ${Option.getOrElse(options.key, () => "")})
            and tag.value is not null
            and tag.value <> ''
            and ${searchFilter}
          group by tag.value
          order by ${tagOrder(options.sort)}, tag.value
        `
  const { rows } = yield* db
    .execute<{ key: string; value: string; count: number; max_timestamp: Date }>(query)
    .pipe(atDatabase)
  const [totalRow] = yield* db
    .select({ value: count() })
    .from(events)
    .where(whereFilters)
    .pipe(atDatabase)
  const grouped = Array.groupBy(rows, (row) => row.key)
  return {
    tags: Object.entries(grouped).map(([key, items]) => ({
      key,
      total: items.reduce((sum, item) => sum + item.count, 0),
      values: items.slice(options.offset, options.offset + options.limit).map((row) => ({
        value: row.value,
        count: row.count,
        last_seen: Math.floor(row.max_timestamp.getTime() / 1000),
      })),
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
    [{ id: issueId, category: row.issue_category }],
    Option.getOrElse(options.trend, () => "auto" as const),
    window,
    Option.toArray(options.environment),
    options.release,
  )
  const evidence =
    row.issue_category === "performance"
      ? (yield* latestOccurrences(db, projectId, [issueId])).get(issueId)
      : undefined
  return yield* withIssueStats(row, stats.get(issueId), evidence)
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

const ignorePatch = Effect.fnUntraced(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: string,
  issueCategory: IssueCategory,
  previousCount: number,
  input: IssueIgnoreInput,
) {
  if (Option.isSome(input.window) && Option.isNone(input.count)) {
    return yield* new InvalidError({ reason: "忽略时间窗口必须配合忽略次数" })
  }
  if (Option.isSome(input.userWindow) && Option.isNone(input.userCount)) {
    return yield* new InvalidError({ reason: "忽略用户窗口必须配合忽略用户数" })
  }
  const duration = Option.getOrNull(input.duration)
  if (duration !== null && duration <= 0) {
    return yield* new InvalidError({ reason: "忽略时长必须大于 0" })
  }
  for (const value of [
    Option.getOrNull(input.count),
    Option.getOrNull(input.window),
    Option.getOrNull(input.userCount),
    Option.getOrNull(input.userWindow),
  ]) {
    if (value !== null && value <= 0) {
      return yield* new InvalidError({ reason: "忽略条件必须大于 0" })
    }
  }
  const hasCondition =
    Option.isSome(input.duration) || Option.isSome(input.count) || Option.isSome(input.userCount)
  if (!hasCondition) return clearedIgnore
  const nowSeconds = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const until = duration === null ? null : toDate(nowSeconds + duration * 60)
  const state: { timesSeen?: number; usersSeen?: number } = {}
  if (Option.isSome(input.count) && Option.isNone(input.window)) {
    state.timesSeen = previousCount
  }
  if (Option.isSome(input.userCount) && Option.isNone(input.userWindow)) {
    const source = issueCategory === "performance" ? issueOccurrences : events
    const [row] = yield* db
      .select({ value: countDistinct(source.userKey) })
      .from(source)
      .where(and(eq(source.projectId, projectId), eq(source.issueId, issueId)))
      .pipe(atDatabase)
    state.usersSeen = row?.value ?? 0
  }
  return {
    ignoreUntil: until,
    ignoreCount: Option.getOrNull(input.count),
    ignoreWindow: Option.getOrNull(input.window),
    ignoreUserCount: Option.getOrNull(input.userCount),
    ignoreUserWindow: Option.getOrNull(input.userWindow),
    ignoreState: state.timesSeen === undefined && state.usersSeen === undefined ? null : state,
  }
})

export const setIssueStatus = Effect.fn("IssueStore.setStatus")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actorId: string,
  resolution: Option.Option<{
    readonly type: "in_next_release" | "in_release"
    readonly anchorAt: number
  }>,
  ignore: Option.Option<IssueIgnoreInput> = Option.none(),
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
  const ignoreValues =
    status === "ignored"
      ? yield* ignorePatch(
          db,
          events,
          projectId,
          issueId,
          previous.issue_category,
          previous.count,
          Option.getOrElse(ignore, () => emptyIgnoreInput),
        )
      : clearedIgnore
  if (previous.status === status) {
    if (status !== "ignored" || Option.isNone(ignore)) return yield* withIssueStats(previous)
    const [sameStatus] = yield* db
      .update(issues)
      .set(ignoreValues)
      .where(target)
      .returning(issueProjection)
      .pipe(atDatabase)
    if (sameStatus === undefined) return yield* new NotFoundError()
    return yield* withIssueStats(sameStatus)
  }
  const [row] = yield* db
    .update(issues)
    .set({ status, ...ignoreValues })
    .where(target)
    .returning(issueProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  yield* recordApiAction(db, projectId, actorId, {
    type: "status_changed",
    issueId,
    previousStatus: previous.status,
    status,
  })
  return yield* withIssueStats(row)
})

export const expireSnoozes = Effect.fn("IssueStore.expireSnoozes")(function* (now: number) {
  const db = yield* Db
  const due = yield* db
    .select({ id: issues.id, projectId: issues.projectId })
    .from(issues)
    .where(
      and(
        eq(issues.status, "ignored"),
        isNotNull(issues.ignoreUntil),
        lte(issues.ignoreUntil, toDate(now)),
      ),
    )
    .orderBy(asc(issues.ignoreUntil), asc(issues.id))
    .limit(500)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)
  if (due.length === 0) return 0
  yield* Effect.forEach(
    due,
    (item) =>
      Effect.gen(function* () {
        const projectId = yield* decodeProjectId(item.projectId)
        const issueId = yield* decodeIssueId(item.id)
        const target = issueTarget(projectId, issueId)
        yield* db
          .update(issues)
          .set({ status: "unresolved", ...clearedIgnore })
          .where(target)
          .pipe(atDatabase)
        yield* recordAction(db, {
          projectId,
          actorId: Option.none(),
          source: "system",
          idempotencyKey: Option.none(),
          action: {
            type: "status_changed",
            issueId,
            previousStatus: "ignored",
            status: "unresolved",
          },
        })
      }),
    { concurrency: 1, discard: true },
  )
  return due.length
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
  yield* deleteInBatches(
    db,
    issueOccurrences,
    sql`${issueOccurrences.projectId} = ${projectId} and ${issueOccurrences.issueId} = ${issueId}`,
    DELETE_BATCH_SIZE,
  )
  yield* db.delete(issues).where(target).pipe(atDatabase)
  yield* recordApiAction(db, projectId, actorId, { type: "issue_deleted", issueId })
  return true
})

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
  const db = yield* Db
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

export const unmergeIssue = Effect.fn("IssueStore.unmerge")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  mergedIssueId: IssueId,
  actorId: string,
) {
  const db = yield* Db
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
  })
})
