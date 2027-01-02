import { events } from "@watchpost/eventstore/db"
import { CorruptError, NotFoundError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  type Queryable,
  atDatabase,
  atDecode,
  deleteInBatches,
  toDate,
} from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { clearResolution, issueTarget, recordApiAction } from "./audit.ts"
import { encodeIssueUpdate, issueProjection } from "./codecs.ts"
import { lockIssueGroups } from "./event-summary.ts"
import { factScope } from "./fact-scope.ts"
import { clearedIgnore, emptyIgnoreInput, ignorePatch } from "./ignore.ts"
import type { IssueDetailOptions, IssueIgnoreInput } from "./issue-store.ts"
import type { IssuePriority, IssueResolution, IssueStatus } from "./model.ts"
import { groupResolutions, issueOccurrences, issues } from "./schema.ts"
import { issueStats, latestOccurrences, resolveWindow, withIssueStats } from "./stats.ts"

const DELETE_BATCH_SIZE = 1000

type IssueUpdatePatch =
  | { readonly priority: IssuePriority }
  | { readonly assigneeId: Option.Option<string> }

const updateIssue = Effect.fn("issues.update")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  patch: IssueUpdatePatch,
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
  const window = yield* resolveWindow(options)
  const stats = yield* issueStats(
    db,
    projectId,
    [{ id: issueId, category: row.issue_category }],
    Option.getOrElse(options.trend, () => "auto" as const),
    window,
    factScope(Option.toArray(options.environment), options.release),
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
  const db = yield* TxDb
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
  const db = yield* TxDb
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
  resolution: Option.Option<IssueResolution>,
  ignore: Option.Option<IssueIgnoreInput>,
) {
  const db = yield* TxDb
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
  const action = yield* recordApiAction(db, projectId, actorId, {
    type: "status_changed",
    issueId,
    previousStatus: previous.status,
    status,
  })
  if (Option.isNone(action)) return yield* new CorruptError({ reason: "缺少状态变更记录" })
  const [row] = yield* db
    .update(issues)
    .set({
      status,
      resolvedAt: status === "resolved" ? action.value.occurredAt : null,
      ...ignoreValues,
    })
    .where(target)
    .returning(issueProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return yield* withIssueStats(row)
})

export const deleteIssue = Effect.fn("IssueStore.delete")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  actorId: string,
) {
  const db = yield* TxDb
  const { rows } = yield* lockIssueGroups(db, projectId, [issueId])
  if (rows.length === 0) return false
  const target = issueTarget(projectId, issueId)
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
