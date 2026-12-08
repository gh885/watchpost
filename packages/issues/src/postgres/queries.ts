import type { IssueId, ProjectId } from "@watchpost/interfaces"
import type { Queryable } from "@watchpost/postgres"
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import {
  IssueError,
  type IssuePriority,
  type IssueStatus,
  type IssueTrendRange,
  type ListOptions,
  type RecordInput,
  type SavedIssueView,
  type SavedIssueViewInput,
} from "../issue-store.ts"
import { parseIssueSearch } from "../search.ts"
import { decodeIssue, groupHashes, issueActivities, issues, savedIssueViews } from "./schema.ts"

const toUnavailable = (cause: unknown): IssueError => new IssueError({ code: "Unavailable", cause })

const toSeconds = (timestamp: number): Date => new Date(timestamp * 1000)

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2
const DEFAULT_SEARCH_WINDOW_SECONDS = 14 * 86400

const valueList = (values: readonly string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )

const envExists = (values: readonly string[]) =>
  sql`exists (select 1 from events e where e.issue_id = ${issues.id} and e.project_id = ${issues.projectId} and e.environment in (${valueList(values)}))`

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

const TREND_BUCKETS = {
  "24h": { seconds: 3600, count: 24 },
  "14d": { seconds: 86400, count: 14 },
} as const

const issueStats = Effect.fn("issues.stats")(function* (
  db: Queryable,
  projectId: ProjectId,
  ids: readonly IssueId[],
  trend: IssueTrendRange,
  window: { readonly start: number; readonly end: number },
  environments: readonly string[],
) {
  const bucket =
    trend === "auto"
      ? { seconds: Math.max(1, Math.ceil((window.end - window.start) / 28)), count: 28 }
      : TREND_BUCKETS[trend]
  const end = toSeconds(window.end)
  const startSeconds = trend === "auto" ? window.start : window.end - bucket.seconds * bucket.count
  const start = toSeconds(startSeconds)
  const periodStart = toSeconds(window.start)
  const environmentScope =
    environments.length > 0
      ? sql`and environment in (${sql.join(
          environments.map((environment) => sql`${environment}`),
          sql`, `,
        )})`
      : sql``
  const inIds = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )
  const userIdentity = sql`coalesce(payload->'user'->>'id', payload->'user'->>'username', payload->'user'->>'email', payload->'user'->>'ip_address')`
  const bucketExpr = sql`floor((extract(epoch from "timestamp") - ${startSeconds}) / ${bucket.seconds})::int`
  const trendRows = yield* db
    .select({
      issueId: sql<string>`issue_id`,
      bucket: sql<string>`${bucketExpr}`,
      events: sql<number>`count(*)::int`,
    })
    .from(sql`events`)
    .where(
      sql`project_id = ${projectId} and issue_id in (${inIds}) and "timestamp" >= ${start} and "timestamp" < ${end} ${environmentScope}`,
    )
    .groupBy(sql`1`, sql`2`)
  const userRows = yield* db
    .select({
      issueId: sql<string>`issue_id`,
      users: sql<number>`count(distinct ${userIdentity})::int`,
      periodEvents: sql<number>`count(*) filter (where "timestamp" >= ${periodStart} and "timestamp" < ${end})::int`,
      periodUsers: sql<number>`count(distinct ${userIdentity}) filter (where "timestamp" >= ${periodStart} and "timestamp" < ${end})::int`,
    })
    .from(sql`events`)
    .where(sql`project_id = ${projectId} and issue_id in (${inIds}) ${environmentScope}`)
    .groupBy(sql`issue_id`)
  const stats = new Map<
    string,
    {
      users: number
      periodEvents: number
      periodUsers: number
      trend: number[]
      trendStart: number
      trendInterval: number
    }
  >(
    ids.map((id) => [
      id,
      {
        users: 0,
        periodEvents: 0,
        periodUsers: 0,
        trend: Array.from({ length: bucket.count }, () => 0),
        trendStart: startSeconds,
        trendInterval: bucket.seconds,
      },
    ]),
  )
  for (const row of trendRows) {
    const entry = stats.get(row.issueId)
    const index = Number(row.bucket)
    if (entry !== undefined && index >= 0 && index < bucket.count) {
      entry.trend[index] = row.events
    }
  }
  for (const row of userRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) {
      entry.users = row.users
      entry.periodEvents = row.periodEvents
      entry.periodUsers = row.periodUsers
    }
  }
  return stats
}, Effect.mapError(toUnavailable))

export const listIssues = Effect.fn("issues.list")(function* (
  db: Queryable,
  projectId: ProjectId,
  options: ListOptions,
) {
  const cursor = options.cursor
  const sort = Option.getOrUndefined(options.sort)
  const parsed = parseIssueSearch(options.search)
  const haystack = sql`lower(${issues.title} || ' ' || ${issues.id}::text || ' ' || coalesce(${issues.location}::text, ''))`
  const now = yield* DateTime.now
  const referenceSeconds = Option.getOrElse(options.end, () =>
    Math.floor(DateTime.toEpochMillis(now) / 1000),
  )
  const startSeconds = Option.getOrElse(
    options.start,
    () => referenceSeconds - DEFAULT_SEARCH_WINDOW_SECONDS,
  )
  const startDate = toSeconds(startSeconds)
  const referenceDate = toSeconds(referenceSeconds)
  const previousStart = toSeconds(startSeconds - (referenceSeconds - startSeconds))
  const eventScope = sql`e.issue_id = ${issues.id} and e.project_id = ${issues.projectId}`
  const environmentScope =
    parsed.environments.length > 0
      ? parsed.environments
      : Option.getOrElse(options.environments, () => [])
  const eventEnvironment =
    environmentScope.length > 0 ? sql`and e.environment in (${valueList(environmentScope)})` : sql``
  const eventCount = (from: Date, to: Date) =>
    sql`(select count(*) from events e where ${eventScope} and e."timestamp" >= ${from} and e."timestamp" < ${to} ${eventEnvironment})`
  const currentEvents = eventCount(startDate, referenceDate)
  const previousEvents = eventCount(previousStart, startDate)
  const usersInPeriod = sql<number>`(select count(distinct coalesce(e.payload->'user'->>'id', e.payload->'user'->>'username', e.payload->'user'->>'email', e.payload->'user'->>'ip_address'))::int from events e where ${eventScope} and e."timestamp" >= ${startDate} and e."timestamp" < ${referenceDate} ${eventEnvironment})`
  const trendGrowth = sql<number>`greatest(0, ${currentEvents} - ${previousEvents})::int`
  const sortMetric =
    sort === "events"
      ? currentEvents
      : sort === "users"
        ? usersInPeriod
        : sort === "trends"
          ? trendGrowth
          : undefined
  const byMetric = sortMetric !== undefined
  const sortTimestamp = sort === "age" ? issues.firstSeen : issues.lastSeen
  const escalatingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and ${currentEvents} >= ${ESCALATION_MIN_EVENTS} and ${currentEvents} > ${previousEvents} * ${ESCALATION_GROWTH_FACTOR}`
  const regressedCondition = sql`exists (select 1 from events e where ${eventScope} and e."timestamp" >= ${startDate} and e."timestamp" < ${referenceDate} ${eventEnvironment} and e."timestamp" > (select max(a.created_at) from issue_activities a where a.issue_id = ${issues.id} and a.project_id = ${issues.projectId} and a.status = 'resolved' and a.created_at < ${referenceDate}))`
  const ongoingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and not (${escalatingCondition}) and not (${regressedCondition})`
  const conditions = [
    parsed.statuses.length > 0
      ? inArray(issues.status, parsed.statuses)
      : Option.match(options.status, {
          onNone: () => undefined,
          onSome: (status) => eq(issues.status, status),
        }),
    parsed.excludedStatuses.length > 0
      ? sql`${issues.status} not in (${valueList(parsed.excludedStatuses)})`
      : undefined,
    parsed.levels.length > 0
      ? inArray(issues.level, parsed.levels)
      : Option.match(options.level, {
          onNone: () => undefined,
          onSome: (level) => eq(issues.level, level),
        }),
    ...parsed.excludedLevels.map((level) => sql`${issues.level} is distinct from ${level}`),
    parsed.priorities.length > 0 ? inArray(issues.priority, parsed.priorities) : undefined,
    parsed.excludedPriorities.length > 0
      ? sql`${issues.priority} not in (${valueList(parsed.excludedPriorities)})`
      : undefined,
    parsed.environments.length > 0
      ? envExists(parsed.environments)
      : environmentScope.length > 0
        ? envExists(environmentScope)
        : undefined,
    ...parsed.excludedEnvironments.map(
      (environment) =>
        sql`not exists (select 1 from events e where e.issue_id = ${issues.id} and e.project_id = ${issues.projectId} and e.environment = ${environment})`,
    ),
    parsed.assigneeIds.length > 0 ? inArray(issues.assigneeId, parsed.assigneeIds) : undefined,
    ...parsed.excludedAssigneeIds.map((id) => sql`${issues.assigneeId} is distinct from ${id}`),
    parsed.requireAssigned ? isNotNull(issues.assigneeId) : undefined,
    parsed.requireUnassigned ? isNull(issues.assigneeId) : undefined,
    Option.match(options.start, {
      onNone: () => undefined,
      onSome: (start) => sql`${issues.lastSeen} >= ${toSeconds(start)}`,
    }),
    Option.match(options.end, {
      onNone: () => undefined,
      onSome: () =>
        sql`exists (select 1 from events e where ${eventScope} and e."timestamp" >= ${startDate} and e."timestamp" < ${referenceDate} ${eventEnvironment})`,
    }),
    parsed.requireNew
      ? sql`${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate}`
      : undefined,
    parsed.excludeNew
      ? sql`not (${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate})`
      : undefined,
    parsed.requireEscalating ? escalatingCondition : undefined,
    parsed.excludeEscalating ? sql`not (${escalatingCondition})` : undefined,
    parsed.requireRegressed ? regressedCondition : undefined,
    parsed.excludeRegressed ? sql`not (${regressedCondition})` : undefined,
    parsed.requireOngoing ? ongoingCondition : undefined,
    parsed.excludeOngoing ? sql`not (${ongoingCondition})` : undefined,
    ...parsed.texts.map((text) => sql`strpos(${haystack}, lower(${text})) > 0`),
    ...parsed.excludedTexts.map((text) => sql`strpos(${haystack}, lower(${text})) = 0`),
    Option.match(cursor, {
      onNone: () => undefined,
      onSome: (cursorValue) =>
        byMetric
          ? sql`(${sortMetric}, ${issues.lastSeen}, ${issues.id}) < (${Option.getOrElse(Option.fromUndefinedOr(cursorValue.count), () => 0)}, ${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`
          : sql`(${sortTimestamp}, ${issues.id}) < (${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`,
    }),
  ]
  const rows = yield* db
    .select({
      issue: issues,
      sortCount: byMetric ? sql<number>`${sortMetric}` : sql<number>`0`,
    })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ...conditions))
    .orderBy(
      ...(byMetric
        ? [desc(sortMetric), desc(issues.lastSeen), desc(issues.id)]
        : [desc(sortTimestamp), desc(issues.id)]),
    )
    .limit(options.limit + 1)
    .pipe(Effect.mapError(toUnavailable))
  const selected = rows.slice(0, options.limit).map((row) => row.issue)
  const stats =
    selected.length === 0
      ? undefined
      : yield* issueStats(
          db,
          projectId,
          selected.map((row) => row.id),
          Option.getOrElse(options.trend, () => "auto" as const),
          { start: startSeconds, end: referenceSeconds },
          environmentScope,
        )
  const items = yield* Effect.forEach(
    selected,
    (row) =>
      decodeIssue({
        ...row,
        user_count: stats?.get(row.id)?.users,
        period_count: stats?.get(row.id)?.periodEvents,
        period_user_count: stats?.get(row.id)?.periodUsers,
        trend: stats?.get(row.id)?.trend,
        trend_start: stats?.get(row.id)?.trendStart,
        trend_interval: stats?.get(row.id)?.trendInterval,
      }),
    { concurrency: 1 },
  )
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? Option.some(
            byMetric
              ? {
                  timestamp: last.lastSeen.getTime(),
                  id: last.id,
                  count: rows[options.limit - 1]?.sortCount ?? 0,
                }
              : {
                  timestamp: (sort === "age" ? last.firstSeen : last.lastSeen).getTime(),
                  id: last.id,
                },
          )
        : Option.none(),
  }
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
) {
  const rows = yield* db
    .select()
    .from(issues)
    .where(issueTarget(projectId, issueId))
    .limit(1)
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* new IssueError({ code: "NotFound", cause: issueId })
  return yield* decodeIssue(row)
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
