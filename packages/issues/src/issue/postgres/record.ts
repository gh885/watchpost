import { UnavailableError } from "@watchpost/failure"
import {
  TxDb,
  type Queryable,
  atDatabase,
  atDecode,
  nowEpochSeconds,
  toDate,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { IssueAction } from "../../action-log/model.ts"
import { recordAction } from "../../action-log/postgres.ts"
import { issueActionLog } from "../../action-log/tables.ts"
import { decodeGroupHash, encodeIssueInsert } from "../codecs.ts"
import type { EventTable } from "../event-table.ts"
import type { IssueId, IssueStatus } from "../model.ts"
import type { RecordInput } from "../service.ts"
import { groupHashes, groupResolutions, issues } from "../tables.ts"
import { clearResolution, decodeIssueId, ingestActionKey } from "./audit.ts"
import { clearedIgnore, ignoreExpiredOnEvent } from "./ignore.ts"

const REGRESSION_GRACE_SECONDS = 5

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
        environment: input.environment,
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
  const db = yield* TxDb
  const identity = and(
    eq(groupHashes.projectId, input.projectId),
    eq(groupHashes.strategy, input.strategy),
    eq(groupHashes.hash, input.hash),
  )
  const [shared] = yield* db
    .select()
    .from(groupHashes)
    .where(identity)
    .for("share")
    .pipe(atDatabase)
  const sharedHash = shared === undefined ? undefined : yield* decodeGroupHash(shared)

  let issueId: IssueId
  let isNew: boolean
  let followUp: IssueAction | undefined

  if (sharedHash !== undefined && sharedHash.issueId !== null) {
    const result = yield* recordExistingIssue(db, events, sharedHash.issueId, input)
    issueId = result.issueId
    isNew = false
    followUp = result.followUp
  } else {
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
        environment: input.environment,
      }
    } else {
      const result = yield* recordExistingIssue(db, events, hash.issueId, input)
      issueId = result.issueId
      isNew = false
      followUp = result.followUp
    }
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
    environment: input.environment,
  })
  if (followUp !== undefined) yield* ingest(followUp)
  return { issueId, isNew }
})
