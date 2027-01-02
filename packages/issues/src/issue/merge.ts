import { events } from "@watchpost/eventstore/db"
import { CorruptError, InvalidError, NotFoundError, UnavailableError } from "@watchpost/failure"
import { Db, TxDb, atDatabase, decodeRow, decodeRows, epochOf, toDate } from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { issueActionLog } from "../action-log/schema.ts"
import { decodeIssueId, issueTarget, recordApiAction } from "./audit.ts"
import { lifetime, lockIssueGroups, subtree, summarize } from "./event-summary.ts"
import { MergedIssueSchema, MergeSnapshotSchema } from "./model.ts"
import { groupHashes, groupResolutions, groupSummaries, issueRedirects, issues } from "./schema.ts"
import { getIssue } from "./triage.ts"

const decodeMergedIssues = decodeRows(MergedIssueSchema)
const decodeSnapshot = decodeRow(MergeSnapshotSchema)

const actionOwner = (issueId: IssueId) => ({
  issueId,
  data: sql`jsonb_set(${issueActionLog.data}, '{issueId}', to_jsonb(${issueId}::text))`,
})

export const resolveIssueId = Effect.fn("IssueStore.resolveId")(function* (
  projectId: ProjectId,
  issueId: IssueId,
) {
  const db = yield* Db
  const [row] = yield* db
    .select({ issueId: groupHashes.issueId })
    .from(issueRedirects)
    .innerJoin(groupHashes, eq(groupHashes.id, issueRedirects.hashId))
    .where(and(eq(groupHashes.projectId, projectId), eq(issueRedirects.previousIssueId, issueId)))
    .pipe(atDatabase)
  return row === undefined ? issueId : yield* decodeIssueId(row.issueId)
})

export const mergeIssues = Effect.fn("IssueStore.merge")(function* (
  projectId: ProjectId,
  issueIds: readonly IssueId[],
  actorId: string,
) {
  const db = yield* TxDb
  const ids = [...new Set(issueIds)]
  if (ids.length < 2) return yield* new InvalidError({ reason: "至少需要合并两个 Issue" })
  const { rows, hashes } = yield* lockIssueGroups(db, projectId, ids)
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
  const parentId = yield* decodeIssueId(primary.id)
  const children = ordered.slice(1)
  const childIds = yield* Effect.forEach(children, (child) => decodeIssueId(child.id), {
    concurrency: 1,
  })
  const resolutions = yield* db
    .select()
    .from(groupResolutions)
    .where(
      and(eq(groupResolutions.projectId, projectId), inArray(groupResolutions.issueId, childIds)),
    )
    .pipe(atDatabase)
  const byIssue = Map.groupBy(hashes, (hash) => hash.issueId)
  const roots = new Map<string, string>()
  for (const row of rows) {
    const members = byIssue.get(row.id) ?? []
    const [root, extra] = members.filter((hash) => hash.parent === null)
    if (
      root === undefined ||
      extra !== undefined ||
      subtree(members, root.id).size !== members.length
    ) {
      return yield* new CorruptError({ reason: "Issue 缺少唯一根指纹" })
    }
    roots.set(row.id, root.id)
    if (members.length === 1) {
      yield* db
        .insert(groupSummaries)
        .values({ hashId: root.id, ...lifetime(row) })
        .pipe(atDatabase)
    } else if (members.some((hash) => hash.summary === null)) {
      return yield* new CorruptError({ reason: "合并问题缺少指纹生命周期" })
    }
  }
  const parentHashId = roots.get(parentId)
  if (parentHashId === undefined) return yield* new CorruptError({ reason: "缺少父指纹" })
  for (const child of children) {
    const hashId = roots.get(child.id)
    if (hashId === undefined) return yield* new CorruptError({ reason: "缺少子指纹" })
    const resolution = resolutions.find((row) => row.issueId === child.id)
    yield* db
      .insert(issueRedirects)
      .values({
        previousIssueId: child.id,
        hashId,
        parentHashId,
        actorId,
        snapshot: {
          title: child.title,
          status: child.status,
          resolvedAt: child.resolvedAt === null ? null : child.resolvedAt.getTime() / 1000,
          resolution:
            resolution === undefined
              ? null
              : {
                  type: resolution.type,
                  anchorAt: resolution.anchorAt.getTime() / 1000,
                  actorId: resolution.actorId,
                },
          priority: child.priority,
          assigneeId: child.assigneeId,
          ignoreUntil: child.ignoreUntil === null ? null : child.ignoreUntil.getTime() / 1000,
          ignoreCount: child.ignoreCount,
          ignoreWindow: child.ignoreWindow,
          ignoreUserCount: child.ignoreUserCount,
          ignoreUserWindow: child.ignoreUserWindow,
          ignoreState: child.ignoreState,
        },
      })
      .pipe(atDatabase)
  }
  yield* db
    .update(events)
    .set({ issueId: parentId })
    .where(and(eq(events.projectId, projectId), inArray(events.issueId, childIds)))
    .pipe(atDatabase)
  yield* db
    .update(groupHashes)
    .set({ issueId: parentId })
    .where(and(eq(groupHashes.projectId, projectId), inArray(groupHashes.issueId, childIds)))
    .pipe(atDatabase)
  yield* db
    .update(issueActionLog)
    .set({
      ...actionOwner(parentId),
      originHashId: sql`coalesce(${issueActionLog.originHashId}, ${issueRedirects.hashId})`,
    })
    .from(issueRedirects)
    .where(
      and(
        eq(issueActionLog.projectId, projectId),
        inArray(issueActionLog.issueId, childIds),
        eq(issueRedirects.previousIssueId, issueActionLog.issueId),
      ),
    )
    .pipe(atDatabase)
  yield* db
    .delete(issues)
    .where(and(eq(issues.projectId, projectId), inArray(issues.id, childIds)))
    .pipe(atDatabase)
  const summary = yield* summarize(ordered, primary.representativeEventId)
  yield* db.update(issues).set(summary).where(issueTarget(projectId, parentId)).pipe(atDatabase)
  yield* recordApiAction(db, projectId, actorId, {
    type: "issues_merged",
    issueId: parentId,
    childIssueIds: childIds,
  })
  return { parent: parentId, children: childIds }
})

const activeMerges = (projectId: ProjectId, issueId: IssueId) =>
  and(
    eq(groupHashes.projectId, projectId),
    eq(groupHashes.issueId, issueId),
    isNotNull(issueRedirects.parentHashId),
  )

export const listMergedIssues = Effect.fn("IssueStore.listMerged")(function* (
  projectId: ProjectId,
  issueId: IssueId,
) {
  const db = yield* Db
  const rows = yield* db
    .select({
      id: issueRedirects.previousIssueId,
      title: sql<string>`${issueRedirects.snapshot}->>'title'`,
      merged_at: epochOf(issueRedirects.createdAt),
      actor_id: issueRedirects.actorId,
    })
    .from(issueRedirects)
    .innerJoin(groupHashes, eq(groupHashes.id, issueRedirects.hashId))
    .where(activeMerges(projectId, issueId))
    .orderBy(desc(issueRedirects.createdAt), desc(issueRedirects.previousIssueId))
    .pipe(atDatabase)
  return yield* decodeMergedIssues(rows)
})

export const unmergeIssue = Effect.fn("IssueStore.unmerge")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  mergedIssueId: IssueId,
  actorId: string,
) {
  const db = yield* TxDb
  const {
    rows: [parent],
    hashes,
  } = yield* lockIssueGroups(db, projectId, [issueId])
  if (parent === undefined) return yield* new NotFoundError()
  const [merge] = yield* db
    .update(issueRedirects)
    .set({ parentHashId: null, snapshot: null })
    .from(groupHashes)
    .where(
      and(
        activeMerges(projectId, issueId),
        eq(issueRedirects.hashId, groupHashes.id),
        eq(issueRedirects.previousIssueId, mergedIssueId),
      ),
    )
    .returning({
      hashId: issueRedirects.hashId,
      snapshot: sql`old.snapshot`,
    })
    .pipe(atDatabase)
  if (merge === undefined) return yield* new NotFoundError()
  const snapshot = yield* decodeSnapshot(merge.snapshot)
  const selected = subtree(hashes, merge.hashId)
  const moved = []
  const kept = []
  for (const hash of hashes) {
    if (hash.summary === null) return yield* new CorruptError({ reason: "缺少指纹生命周期" })
    if (selected.has(hash.id)) moved.push(hash.summary)
    else kept.push(hash.summary)
  }
  const restored = yield* summarize(moved, parent.representativeEventId)
  const remaining = yield* summarize(kept, parent.representativeEventId)
  if (restored.count + remaining.count !== parent.count)
    return yield* new CorruptError({ reason: "合并前后计数不一致" })
  const [created] = yield* db
    .insert(issues)
    .values({
      projectId,
      type: "error",
      ...restored,
      status: snapshot.status,
      resolvedAt: snapshot.resolvedAt === null ? null : toDate(snapshot.resolvedAt),
      priority: snapshot.priority,
      assigneeId: snapshot.assigneeId,
      ignoreUntil: snapshot.ignoreUntil === null ? null : toDate(snapshot.ignoreUntil),
      ignoreCount: snapshot.ignoreCount,
      ignoreWindow: snapshot.ignoreWindow,
      ignoreUserCount: snapshot.ignoreUserCount,
      ignoreUserWindow: snapshot.ignoreUserWindow,
      ignoreState: snapshot.ignoreState,
    })
    .returning({ id: issues.id })
    .pipe(atDatabase)
  if (created === undefined) return yield* new UnavailableError({ reason: "Issue 写入没有返回行" })
  const newIssueId = yield* decodeIssueId(created.id)
  if (snapshot.resolution !== null) {
    const resolution = snapshot.resolution
    yield* db
      .insert(groupResolutions)
      .values({
        projectId,
        issueId: newIssueId,
        type: resolution.type,
        actorId: resolution.actorId,
        anchorAt: toDate(resolution.anchorAt),
      })
      .pipe(atDatabase)
  }
  const move = and(
    eq(groupHashes.projectId, projectId),
    eq(groupHashes.issueId, issueId),
    inArray(groupHashes.id, [...selected]),
  )
  yield* db
    .update(events)
    .set({ issueId: newIssueId })
    .from(groupHashes)
    .where(
      and(
        move,
        eq(events.projectId, projectId),
        eq(events.issueId, issueId),
        sql`${events.grouping}->>'strategy' = ${groupHashes.strategy} and ${events.grouping}->>'hash' = ${groupHashes.hash}`,
      ),
    )
    .pipe(atDatabase)
  yield* db.update(groupHashes).set({ issueId: newIssueId }).where(move).pipe(atDatabase)
  yield* db
    .update(issueActionLog)
    .set(actionOwner(newIssueId))
    .where(
      and(
        eq(issueActionLog.projectId, projectId),
        eq(issueActionLog.issueId, issueId),
        inArray(issueActionLog.originHashId, [...selected]),
      ),
    )
    .pipe(atDatabase)
  const singles = [moved, kept].flatMap((part) =>
    part.length === 1 ? part.map((row) => row.hashId) : [],
  )
  if (singles.length > 0)
    yield* db.delete(groupSummaries).where(inArray(groupSummaries.hashId, singles)).pipe(atDatabase)
  yield* db.update(issues).set(remaining).where(issueTarget(projectId, issueId)).pipe(atDatabase)
  yield* recordApiAction(db, projectId, actorId, {
    type: "issues_unmerged",
    issueId,
    mergedIssueId,
    unmergedIssueId: newIssueId,
  })
  return yield* getIssue(projectId, newIssueId, {
    environment: Option.none(),
    release: Option.none(),
    trend: Option.none(),
    start: Option.none(),
    end: Option.none(),
  }).pipe(Effect.provideService(Db, db))
})
