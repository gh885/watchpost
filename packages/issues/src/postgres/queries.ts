import type { IssueId, ProjectId } from "@watchpost/interfaces"
import type { Queryable } from "@watchpost/postgres"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect } from "effect"
import { IssueError, type IssueStatus, type ListOptions, type RecordInput } from "../issue-store.ts"
import { decodeIssue, groupHashes, issueActivities, issues } from "./schema.ts"

const toUnavailable = (cause: unknown): IssueError => new IssueError({ code: "Unavailable", cause })

const toSeconds = (timestamp: number): Date => new Date(timestamp * 1000)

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
        location: input.location ?? null,
        level: input.level ?? null,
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
      level: sql`case when ${newer} then coalesce(${input.level ?? null}, ${issues.level}) else ${issues.level} end`,
      title: sql`case when ${newer} then ${input.title} else ${issues.title} end`,
      location: sql`case when ${newer} then coalesce(${input.location === undefined ? null : JSON.stringify(input.location)}::jsonb, ${issues.location}) else ${issues.location} end`,
      representativeEventId: sql`case when ${newer} then ${input.eventId} else ${issues.representativeEventId} end`,
    })
    .where(and(eq(issues.id, hash.issueId), eq(issues.projectId, input.projectId)))
    .pipe(Effect.mapError(toUnavailable))
  return { issueId: hash.issueId, isNew: false }
})

export const listIssues = Effect.fn("issues.list")(function* (
  db: Queryable,
  projectId: ProjectId,
  options: ListOptions,
) {
  const rows = yield* db
    .select()
    .from(issues)
    .where(
      and(
        eq(issues.projectId, projectId),
        options.status === undefined ? undefined : eq(issues.status, options.status),
        options.level === undefined ? undefined : eq(issues.level, options.level),
        options.start === undefined
          ? undefined
          : sql`${issues.lastSeen} >= ${toSeconds(options.start)}`,
        options.search === undefined || options.search === ""
          ? undefined
          : sql`strpos(lower(${issues.title} || ' ' || ${issues.id}::text || ' ' || coalesce(${issues.location}::text, '')), lower(${options.search})) > 0`,
        options.cursor === undefined
          ? undefined
          : sql`(${issues.lastSeen}, ${issues.id}) < (${new Date(options.cursor.timestamp)}, ${options.cursor.id}::uuid)`,
      ),
    )
    .orderBy(desc(issues.lastSeen), desc(issues.id))
    .limit(options.limit + 1)
    .pipe(Effect.mapError(toUnavailable))
  const selected = rows.slice(0, options.limit)
  const items = yield* Effect.forEach(selected, decodeIssue)
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? { timestamp: last.lastSeen.getTime(), id: last.id }
        : undefined,
  }
})

export const getIssue = Effect.fn("issues.get")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
) {
  const rows = yield* db
    .select()
    .from(issues)
    .where(and(eq(issues.projectId, projectId), eq(issues.id, issueId)))
    .limit(1)
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return yield* new IssueError({ code: "NotFound", cause: issueId })
  return yield* decodeIssue(row)
})

export const setIssueStatus = Effect.fn("issues.setStatus")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actorId: string,
) {
  const target = and(eq(issues.projectId, projectId), eq(issues.id, issueId))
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
