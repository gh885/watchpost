import { CorruptError } from "@watchpost/failure"
import { Db, TxDb, atDatabase, toNullableDate } from "@watchpost/postgres"
import { asc, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import type { CommitFileChangeType, ReleaseCommitInput, ReleaseId } from "./model.ts"
import { prepareReleaseCommits } from "./prepare-commits.ts"
import { decodeFileChanges, queryReleaseCommits } from "./projections.ts"
import { commitFileChanges, commits, releaseCommits, releases } from "./schema.ts"

export const commitOps = {
  setCommits: Effect.fn("ReleaseStore.setCommits")(function* (
    releaseId: ReleaseId,
    inputs: readonly ReleaseCommitInput[],
  ) {
    const db = yield* TxDb
    const prepared = prepareReleaseCommits(inputs)
    yield* db.delete(releaseCommits).where(eq(releaseCommits.releaseId, releaseId)).pipe(atDatabase)
    if (prepared.length === 0) return 0
    const [releaseRow] = yield* db
      .select({ organizationId: releases.organizationId })
      .from(releases)
      .where(eq(releases.id, releaseId))
      .limit(1)
      .pipe(atDatabase)
    if (releaseRow === undefined) return yield* new CorruptError({ reason: "Release 不存在" })
    const stored = yield* db
      .insert(commits)
      .values(
        prepared.map((commit) => ({
          organizationId: releaseRow.organizationId,
          repository: commit.repository,
          key: commit.id,
          message: Option.getOrNull(commit.message),
          authorName: Option.getOrNull(commit.authorName),
          authorEmail: Option.getOrNull(commit.authorEmail),
          committedAt: toNullableDate(commit.committedAt),
        })),
      )
      .onConflictDoUpdate({
        target: [commits.organizationId, commits.repository, commits.key],
        set: {
          message: sql`coalesce(excluded.message, ${commits.message})`,
          authorName: sql`coalesce(excluded.author_name, ${commits.authorName})`,
          authorEmail: sql`coalesce(excluded.author_email, ${commits.authorEmail})`,
          committedAt: sql`coalesce(excluded.committed_at, ${commits.committedAt})`,
        },
      })
      .returning({ id: commits.id, key: commits.key, repository: commits.repository })
      .pipe(atDatabase)
    const idByCommit = new Map(stored.map((row) => [`${row.repository}\u0000${row.key}`, row.id]))
    const fileChanges: { commitId: string; filename: string; type: CommitFileChangeType }[] = []
    const links: { releaseId: ReleaseId; commitId: string; order: number }[] = []
    for (const [index, commit] of prepared.entries()) {
      const commitId = idByCommit.get(`${commit.repository}\u0000${commit.id}`)
      if (commitId === undefined) return yield* new CorruptError({ reason: "提交写入后读取为空" })
      links.push({ releaseId, commitId, order: index })
      for (const file of commit.patchSet) {
        fileChanges.push({ commitId, filename: file.path, type: file.type })
      }
    }
    if (fileChanges.length > 0) {
      yield* db.insert(commitFileChanges).values(fileChanges).onConflictDoNothing().pipe(atDatabase)
    }
    yield* db.insert(releaseCommits).values(links).pipe(atDatabase)
    return prepared.length
  }),

  clearCommits: Effect.fn("ReleaseStore.clearCommits")(function* (releaseId: ReleaseId) {
    const db = yield* Db
    yield* db.delete(releaseCommits).where(eq(releaseCommits.releaseId, releaseId)).pipe(atDatabase)
  }),

  commitsForRelease: Effect.fn("ReleaseStore.commitsForRelease")(function* (releaseId: ReleaseId) {
    const db = yield* Db
    return yield* queryReleaseCommits(db, releaseId)
  }),

  fileChangesForRelease: Effect.fn("ReleaseStore.fileChangesForRelease")(function* (
    releaseId: ReleaseId,
  ) {
    const db = yield* Db
    return yield* db
      .select({
        filename: commitFileChanges.filename,
        type: commitFileChanges.type,
        commit_id: commits.key,
        commit_message: commits.message,
        author_name: commits.authorName,
        repository: commits.repository,
      })
      .from(releaseCommits)
      .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
      .innerJoin(commitFileChanges, eq(commitFileChanges.commitId, commits.id))
      .where(eq(releaseCommits.releaseId, releaseId))
      .orderBy(asc(commitFileChanges.filename), asc(releaseCommits.order))
      .pipe(atDatabase, Effect.flatMap(decodeFileChanges))
  }),
}
