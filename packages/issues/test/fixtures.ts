import type { EventId } from "@watchpost/events"
import { events } from "@watchpost/eventstore/db"
import { Db, toDate } from "@watchpost/postgres"
import { eventId, projectId } from "@watchpost/testing/ids"
import { inTx } from "@watchpost/testing/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { eq } from "drizzle-orm"
import { Effect, Option } from "effect"

import {
  ActionLog,
  IssueStore,
  groupResolutions,
  issueActionLog,
  type IssueDetailOptions,
  type ListOptions,
  type RecordInput,
} from "../src/db.ts"
import type { IssueResolution, IssueStatus } from "../src/issue/model.ts"

const detailOptions: IssueDetailOptions = {
  environment: Option.none(),
  release: Option.none(),
  trend: Option.none(),
  start: Option.none(),
  end: Option.none(),
}

export const makeListOptions = (overrides: Partial<ListOptions> = {}): ListOptions => ({
  status: overrides.status ?? Option.none(),
  release: overrides.release ?? Option.none(),
  search: overrides.search ?? Option.none(),
  level: overrides.level ?? Option.none(),
  environments: overrides.environments ?? [],
  sort: overrides.sort ?? Option.none(),
  trend: overrides.trend ?? Option.none(),
  start: overrides.start ?? Option.none(),
  end: overrides.end ?? Option.none(),
  limit: overrides.limit ?? 25,
  cursor: overrides.cursor ?? Option.none(),
})

export const makeRecord = (
  overrides: Partial<RecordInput> & { readonly eventId: EventId; readonly timestamp: number },
): RecordInput => ({
  projectId: overrides.projectId ?? projectId("1"),
  type: overrides.type ?? "error",
  hash: overrides.hash ?? "hash-default",
  strategy: overrides.strategy ?? "exception:stacktrace",
  eventId: overrides.eventId,
  title: overrides.title ?? "TypeError: cannot read property",
  location: overrides.location ?? Option.none(),
  level: overrides.level ?? Option.some("error"),
  timestamp: overrides.timestamp,
  environment: overrides.environment ?? Option.none(),
  release: overrides.release ?? Option.none(),
  userKey: overrides.userKey ?? Option.none(),
})

export const recordIssueIn = (
  pid: ProjectId,
  hash: string,
  seq: number,
  timestamp: number,
  extra: Partial<RecordInput> = {},
) =>
  Effect.flatMap(IssueStore, (store) =>
    store.record(makeRecord({ projectId: pid, hash, eventId: eventId(seq), timestamp, ...extra })),
  )

export const recordIssue = (
  pid: ProjectId,
  hash: string,
  seq: number,
  timestamp: number,
  extra: Partial<RecordInput> = {},
) => inTx(recordIssueIn(pid, hash, seq, timestamp, extra))

export const setStatus = (
  pid: ProjectId,
  issueId: IssueId,
  status: IssueStatus,
  actor: string,
  resolution: Option.Option<IssueResolution> = Option.none(),
) =>
  inTx(
    Effect.flatMap(IssueStore, (store) =>
      store.setStatus(pid, issueId, status, actor, resolution, Option.none()),
    ),
  )

export const getDetail = (pid: ProjectId, issueId: IssueId) =>
  Effect.flatMap(IssueStore, (store) => store.get(pid, issueId, detailOptions))

export const readResolvedAt = Effect.fnUntraced(function* (pid: ProjectId, issueId: IssueId) {
  const log = yield* ActionLog
  const page = yield* log.listForIssue(pid, issueId, 10, Option.none())
  const occurredAt = page.items.find(
    (item) => item.action.type === "status_changed" && item.action.status === "resolved",
  )?.position.occurredAt
  if (occurredAt === undefined) throw new Error("未记录解决活动时间")
  return occurredAt
})

export const readAllActionsForIssue = Effect.fnUntraced(function* (issueId: IssueId) {
  const db = yield* Db
  return yield* db
    .select({
      id: issueActionLog.id,
      type: issueActionLog.type,
      source: issueActionLog.source,
      actorId: issueActionLog.actorId,
      data: issueActionLog.data,
    })
    .from(issueActionLog)
    .where(eq(issueActionLog.issueId, issueId))
    .orderBy(issueActionLog.id)
    .pipe(Effect.orDie)
})

export const readResolutionRows = Effect.fnUntraced(function* (issueId: IssueId) {
  const db = yield* Db
  return yield* db
    .select()
    .from(groupResolutions)
    .where(eq(groupResolutions.issueId, issueId))
    .pipe(Effect.orDie)
})

export const insertEventIndex = Effect.fnUntraced(function* (input: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: EventId
  readonly timestamp: number
  readonly title?: string
  readonly environment?: string
  readonly release?: string
}) {
  const db = yield* Db
  yield* db
    .insert(events)
    .values({
      projectId: input.projectId,
      issueId: input.issueId,
      eventId: input.eventId,
      timestamp: toDate(input.timestamp),
      type: "error",
      level: "error",
      environment: input.environment ?? null,
      release: input.release ?? null,
      userKey: null,
      configRevision: 1,
      grouping: { strategy: "exception:stacktrace", source: "default", components: [], hash: "h" },
      title: input.title ?? "TypeError: test",
    })
    .pipe(Effect.orDie)
})

export const recordInNewTx = Effect.fnUntraced(function* (input: RecordInput) {
  const store = yield* IssueStore
  return yield* inTx(store.record(input))
})
