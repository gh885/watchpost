import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  deleteInBatches,
  msCursorBefore,
  msCursorEpoch,
  msTruncated,
  slicePage,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, gte, lt } from "drizzle-orm"
import { Effect } from "effect"

import {
  decodeIssueOccurrences,
  encodeIssueOccurrenceInsert,
  issueOccurrenceProjection,
} from "../codecs.ts"
import type { IssueId } from "../model.ts"
import type { ListOccurrencesOptions, RecordOccurrenceInput } from "../service.ts"
import { issueOccurrences } from "../tables.ts"

export const recordIssueOccurrence = Effect.fn("IssueStore.recordOccurrence")(function* (
  input: RecordOccurrenceInput,
) {
  const db = yield* TxDb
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
