import { CorruptError, UnavailableError } from "@watchpost/failure"
import { atDatabase, type Queryable } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, eq, inArray, isNotNull } from "drizzle-orm"
import { Effect } from "effect"

import { groupHashes, groupSummaries, issueRedirects, issues } from "./schema.ts"

export type Lifetime = Omit<typeof groupSummaries.$inferSelect, "hashId">

export const lockIssueGroups = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: ProjectId,
  ids: readonly string[],
) {
  const groups = and(eq(groupHashes.projectId, projectId), inArray(groupHashes.issueId, ids))
  const locked = yield* db
    .select({ id: groupHashes.id })
    .from(groupHashes)
    .where(groups)
    .orderBy(groupHashes.id)
    .for("update")
    .pipe(atDatabase)
  const rows = yield* db
    .select()
    .from(issues)
    .where(and(eq(issues.projectId, projectId), inArray(issues.id, ids)))
    .orderBy(issues.id)
    .for("update")
    .pipe(atDatabase)
  const hashes = yield* db
    .select({
      id: groupHashes.id,
      issueId: groupHashes.issueId,
      parent: issueRedirects.parentHashId,
      summary: groupSummaries,
    })
    .from(groupHashes)
    .leftJoin(
      issueRedirects,
      and(eq(issueRedirects.hashId, groupHashes.id), isNotNull(issueRedirects.parentHashId)),
    )
    .leftJoin(groupSummaries, eq(groupSummaries.hashId, groupHashes.id))
    .where(groups)
    .orderBy(groupHashes.id)
    .pipe(atDatabase)
  if (hashes.length !== locked.length || hashes.some((hash, i) => hash.id !== locked[i]?.id)) {
    return yield* new UnavailableError({ reason: "Issue 指纹归属已改变，请重试" })
  }
  return { rows, hashes }
})

export const lifetime = (row: Lifetime): Lifetime => ({
  title: row.title,
  location: row.location,
  level: row.level,
  firstSeen: row.firstSeen,
  lastSeen: row.lastSeen,
  count: row.count,
  representativeEventId: row.representativeEventId,
})

export const summarize = Effect.fnUntraced(function* (
  rows: readonly Lifetime[],
  preferred: string,
) {
  let latest = rows[0]
  if (latest === undefined) return yield* new CorruptError({ reason: "缺少指纹生命周期" })
  let firstSeen = latest.firstSeen
  let count = 0
  for (const row of rows) {
    count += row.count
    if (row.firstSeen < firstSeen) firstSeen = row.firstSeen
    if (
      row.lastSeen > latest.lastSeen ||
      (row.lastSeen.getTime() === latest.lastSeen.getTime() &&
        row.representativeEventId === preferred)
    )
      latest = row
  }
  return { ...lifetime(latest), count, firstSeen }
})

export const subtree = (
  hashes: readonly { readonly id: string; readonly parent: string | null }[],
  root: string,
) => {
  const children = Map.groupBy(hashes, (hash) => hash.parent)
  const selected = new Set([root])
  for (const id of selected) {
    for (const child of children.get(id) ?? []) selected.add(child.id)
  }
  return selected
}
