import type { EventId, ProjectEvent } from "@watchpost/events"
import type { EventPayload } from "@watchpost/inbox"
import { IngestQueue, OutcomeStore, errorInbox, ingestOutcomes } from "@watchpost/inbox/db"
import { EventManager, type SaveOptions, type SaveResult } from "@watchpost/ingest"
import { IssueStore, type IssueDetailOptions } from "@watchpost/issues/db"
import { Db } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/db"
import { waitUntil } from "@watchpost/testing/effect"
import { makeProjectEvent } from "@watchpost/testing/events"
import { decodeIssueId, organizationId } from "@watchpost/testing/ids"
import type { ProjectId } from "@watchpost/wire"
import { eq } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"

import { eventConsumer } from "../src/ingest/consumer.ts"
import { workerStoresLayer } from "../src/layer.ts"

export const ORG_ID = organizationId("019845e1-682f-4b02-a706-3b2422d13e01")

export const workerTestLayer = workerStoresLayer({ artifactsRetentionDays: 30 })

export const makePayload = (event: ProjectEvent, receivedAt: number): EventPayload => ({
  version: 1,
  event,
  receivedAt,
  projectRoot: Option.none(),
  configRevision: 1,
})

export const enqueue = (pid: ProjectId, eid: EventId, timestamp: number, receivedAt = timestamp) =>
  Effect.flatMap(IngestQueue, (queue) =>
    queue.insert(
      makePayload(makeProjectEvent({ projectId: pid, eventId: eid, timestamp }), receivedAt),
    ),
  )

export const saveOptions = (
  receivedAt: number,
  complete: SaveOptions["complete"] = Option.none(),
): SaveOptions => ({
  receivedAt,
  configRevision: 1,
  complete,
  projectRoot: Option.none(),
})

export const storedResult = (
  event: ProjectEvent,
  issueId = decodeIssueId("019845e1-682f-4b02-a706-3b2422d13f01"),
): SaveResult => ({
  kind: "stored",
  eventId: event.event.event_id,
  issueId,
})

export const seedProject = Effect.fnUntraced(function* (id: ProjectId, slug: string) {
  const db = yield* Db
  yield* db.insert(projects).values({ id, organizationId: ORG_ID, slug }).pipe(Effect.orDie)
})

const detailOptions: IssueDetailOptions = {
  environment: Option.none(),
  release: Option.none(),
  trend: Option.none(),
  start: Option.none(),
  end: Option.none(),
}

export const getIssue = (pid: ProjectId, id: string) =>
  Effect.flatMap(IssueStore, (store) => store.get(pid, decodeIssueId(id), detailOptions))

export type InboxRow = {
  readonly state: string
  readonly attempts: number
  readonly leaseToken: string | null
  readonly lastError: string | null
}

export const readInboxRow = (eid: EventId): Effect.Effect<Option.Option<InboxRow>, never, Db> =>
  Effect.flatMap(Db, (db) =>
    db
      .select({
        state: errorInbox.state,
        attempts: errorInbox.attempts,
        leaseToken: errorInbox.leaseToken,
        lastError: errorInbox.lastError,
      })
      .from(errorInbox)
      .where(eq(errorInbox.eventId, eid))
      .pipe(
        Effect.orDie,
        Effect.map(([row]) => Option.fromUndefinedOr(row)),
      ),
  )

export const readOutcomesForProject = (pid: ProjectId) =>
  Effect.flatMap(Db, (db) =>
    db
      .select({ outcome: ingestOutcomes.outcome, reason: ingestOutcomes.reason })
      .from(ingestOutcomes)
      .where(eq(ingestOutcomes.projectId, pid))
      .pipe(Effect.orDie),
  )

export const waitForInboxState = (eid: EventId, predicate: (row: InboxRow) => boolean) =>
  waitUntil(
    `inbox(${eid}) 状态满足条件`,
    Effect.map(readInboxRow(eid), (row) => Option.filter(row, predicate)),
    { intervalMs: 25 },
  )

export const waitForInboxDeleted = (eid: EventId) =>
  waitUntil(
    `inbox(${eid}) 已消费删除`,
    Effect.map(readInboxRow(eid), (row) =>
      Option.isNone(row) ? Option.some(true) : Option.none(),
    ),
    { intervalMs: 25 },
  )

export const waitForOutcomes = (pid: ProjectId, expectedLength: number) =>
  waitUntil(
    `outcome(${pid}) 达到 ${String(expectedLength)} 条`,
    Effect.map(readOutcomesForProject(pid), (rows) =>
      rows.length >= expectedLength ? Option.some(rows) : Option.none(),
    ),
    { intervalMs: 25 },
  )

export const fakeEventManager = (
  save: Parameters<typeof EventManager.of>[0]["save"],
): Layer.Layer<EventManager> => Layer.succeed(EventManager, EventManager.of({ save }))

export const eventConsumerLayer = (maxAttempts: number, manager: Layer.Layer<EventManager>) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const outcomes = yield* OutcomeStore
      return eventConsumer("error", {
        concurrency: 1,
        leaseSeconds: 30,
        maxAttempts,
        pollMilliseconds: 20,
        retryBackoffCapSeconds: 60,
      }).pipe(
        Layer.provide(manager),
        Layer.provide(Layer.succeed(IngestQueue, queue)),
        Layer.provide(Layer.succeed(OutcomeStore, outcomes)),
      )
    }),
  )

export const withEventConsumer = <A, E, R>(
  maxAttempts: number,
  manager: Layer.Layer<EventManager>,
  body: Effect.Effect<A, E, R>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* Layer.build(eventConsumerLayer(maxAttempts, manager))
      return yield* body
    }),
  )
