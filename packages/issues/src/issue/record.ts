import { UnavailableError } from "@watchpost/failure"
import {
  TxDb,
  type Queryable,
  atDatabase,
  atDecode,
  nowEpochSeconds,
  toDate,
} from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, eq, isNotNull, sql, type SQL } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { IssueAction } from "../action-log/model.ts"
import { recordAction } from "../action-log/record.ts"
import { clearResolution, decodeIssueId, ingestActionKey } from "./audit.ts"
import { decodeGroupHash, encodeIssueInsert } from "./codecs.ts"
import type { Lifetime } from "./event-summary.ts"
import { clearedIgnore, ignoreExpiredOnEvent } from "./ignore.ts"
import type { RecordInput } from "./issue-store.ts"
import type { IssueStatus } from "./model.ts"
import { groupHashes, groupResolutions, groupSummaries, issues } from "./schema.ts"

const REGRESSION_GRACE_SECONDS = 5

const isRegression = Effect.fn("issues.isRegression")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: string,
  eventTimestamp: Date,
  existing: {
    readonly status: IssueStatus
    readonly lastSeen: Date
    readonly resolvedAt: Date | null
  },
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
  const lastSeen = existing.lastSeen.getTime() / 1000
  const boundary = (existing.resolvedAt ?? existing.lastSeen).getTime() / 1000
  return Math.max(eventTimestamp.getTime() / 1000, lastSeen) - REGRESSION_GRACE_SECONDS > boundary
    ? Option.some(boundary)
    : Option.none()
})

const lifetimePatch = (
  table: typeof issues | typeof groupSummaries,
  input: RecordInput,
  timestamp: Date,
): Record<keyof Lifetime, SQL> => {
  const newer = sql`${timestamp} >= ${table.lastSeen}`
  const location = Option.map(input.location, (loc) => JSON.stringify(loc))
  return {
    count: sql`${table.count} + 1`,
    firstSeen: sql`least(${table.firstSeen}, ${timestamp})`,
    lastSeen: sql`greatest(${table.lastSeen}, ${timestamp})`,
    level: sql`case when ${newer} then coalesce(${Option.getOrNull(input.level)}, ${table.level}) else ${table.level} end`,
    title: sql`case when ${newer} then ${input.title} else ${table.title} end`,
    location: sql`case when ${newer} then coalesce(${Option.getOrNull(location)}::jsonb, ${table.location}) else ${table.location} end`,
    representativeEventId: sql`case when ${newer} then ${input.eventId} else ${table.representativeEventId} end`,
  }
}

const recordExistingIssue = Effect.fn("issues.recordExisting")(function* (
  db: Queryable,
  rawIssueId: string,
  hashId: string,
  input: RecordInput,
) {
  const timestamp = toDate(input.timestamp)
  const target = and(eq(issues.id, rawIssueId), eq(issues.projectId, input.projectId))
  const [existing] = yield* db
    .select({
      issueCategory: issues.issueCategory,
      status: issues.status,
      resolvedAt: issues.resolvedAt,
      component: groupSummaries.hashId,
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
    .leftJoin(groupSummaries, eq(groupSummaries.hashId, hashId))
    .where(target)
    .for("update", { of: issues })
    .pipe(atDatabase)
  if (existing === undefined) return yield* new UnavailableError({ reason: "Issue 已被删除" })
  const issueId = yield* decodeIssueId(rawIssueId)
  const nowSeconds = yield* nowEpochSeconds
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
        projectId: input.projectId,
        issueId: rawIssueId,
        existing,
        input,
        nowSeconds,
      },
      existing.count + 1,
    ))
  const reopen = Option.isSome(regression) || ignoredExpired
  const ignorePatch = ignoredExpired ? clearedIgnore : {}
  yield* db
    .update(issues)
    .set({
      ...lifetimePatch(issues, input, timestamp),
      status: reopen ? "unresolved" : existing.status,
      resolvedAt: reopen ? null : existing.resolvedAt,
      ...ignorePatch,
    })
    .where(target)
    .pipe(atDatabase)
  if (existing.component !== null) {
    yield* db
      .update(groupSummaries)
      .set(lifetimePatch(groupSummaries, input, timestamp))
      .where(eq(groupSummaries.hashId, hashId))
      .pipe(atDatabase)
  }
  let followUp = Option.none<IssueAction>()
  if (Option.isSome(regression)) {
    yield* clearResolution(db, rawIssueId)
    followUp = Option.some({
      type: "issue_regressed",
      issueId,
      eventId: input.eventId,
      timestamp: input.timestamp,
      environment: input.environment,
      resolvedAt: regression.value,
    })
  } else if (ignoredExpired) {
    followUp = Option.some({
      type: "status_changed",
      issueId,
      previousStatus: "ignored",
      status: "unresolved",
    })
  }
  return { issueId, followUp }
})

const lockHash = Effect.fnUntraced(function* (db: Queryable, input: RecordInput) {
  const identity = and(
    eq(groupHashes.projectId, input.projectId),
    eq(groupHashes.strategy, input.strategy),
    eq(groupHashes.hash, input.hash),
  )
  const [shared] = yield* db
    .select()
    .from(groupHashes)
    .where(and(identity, isNotNull(groupHashes.issueId)))
    .for("share")
    .pipe(atDatabase)
  if (shared !== undefined) return yield* decodeGroupHash(shared)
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
  return yield* decodeGroupHash(locked)
})

export const recordIssue = Effect.fn("IssueStore.record")(function* (input: RecordInput) {
  const db = yield* TxDb
  const hash = yield* lockHash(db, input)
  let issueId: IssueId
  let followUp: Option.Option<IssueAction>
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
    yield* db
      .update(groupHashes)
      .set({ issueId: row.id })
      .where(eq(groupHashes.id, hash.id))
      .pipe(atDatabase)
    issueId = yield* decodeIssueId(row.id)
    followUp = Option.some({
      type: "issue_created",
      issueId,
      eventId: input.eventId,
      timestamp: input.timestamp,
      environment: input.environment,
    })
  } else {
    const result = yield* recordExistingIssue(db, hash.issueId, hash.id, input)
    issueId = result.issueId
    followUp = result.followUp
  }

  const ingest = (action: IssueAction) =>
    recordAction(db, {
      projectId: input.projectId,
      actorId: Option.none(),
      source: "ingest",
      hashId: hash.id,
      action,
      idempotencyKey: ingestActionKey(action),
    })
  yield* ingest({
    type: "event_counted",
    issueId,
    eventId: input.eventId,
    timestamp: input.timestamp,
    environment: input.environment,
  })
  if (Option.isSome(followUp)) yield* ingest(followUp.value)
  return { issueId, hashId: hash.id, isNew: hash.issueId === null }
})
