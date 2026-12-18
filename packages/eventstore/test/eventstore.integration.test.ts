import { assert } from "@effect/vitest"
import {
  EventIdSchema,
  GROUPING_STRATEGY,
  RAW_EVENT_VERSION,
  type EventId,
  type ProjectEvent,
  type User,
} from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues"
import { Db, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { Cursor } from "@watchpost/wire"
import { and, eq } from "drizzle-orm"
import { Effect, Exit, Option, Schema } from "effect"

import { eventStoreLayer } from "../src/db/index.ts"
import { eventNodes, events } from "../src/db/schema.ts"
import type { EventSummary } from "../src/index.ts"
import {
  EventStore,
  type EventMetadata,
  type IssueEventOptions,
  type ListOptions,
} from "../src/service.ts"

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const issueId = (suffix: string): IssueId =>
  Option.getOrThrow(
    Schema.decodeOption(IssueIdSchema)(`019845e1-682f-4b02-a706-3b2422d13${suffix}`),
  )

const makeProjectEvent = (options: {
  readonly projectId?: ProjectId
  readonly eventId: EventId
  readonly timestamp: number
  readonly environment?: string
  readonly release?: string
  readonly user?: User
  readonly extraRaw?: Record<string, unknown>
}): ProjectEvent => {
  const pid = options.projectId ?? projectId("301")
  const baseEvent = {
    type: "error" as const,
    event_id: options.eventId,
    timestamp: options.timestamp,
    level: "error" as const,
    ...(options.environment !== undefined ? { environment: options.environment } : {}),
    ...(options.release !== undefined ? { release: options.release } : {}),
    ...(options.user !== undefined ? { user: options.user } : {}),
    message: { formatted: `Error ${options.eventId}` },
  }
  return {
    project_id: pid,
    event: baseEvent,
    raw: {
      ...baseEvent,
      ...options.extraRaw,
    },
  }
}

const makeMetadata = (options: {
  readonly issueId: IssueId
  readonly receivedAt: number
  readonly title?: string
}): EventMetadata => ({
  issueId: options.issueId,
  receivedAt: options.receivedAt,
  configRevision: 1,
  title: options.title ?? "Error: test",
  location: Option.none(),
  grouping: {
    strategy: GROUPING_STRATEGY,
    source: "default",
    components: ["Error: test"],
    hash: "hash-1",
  },
})

const makeListOptions = (overrides: Partial<ListOptions> = {}): ListOptions => ({
  environment: overrides.environment ?? Option.none(),
  release: overrides.release ?? Option.none(),
  start: overrides.start ?? Option.none(),
  end: overrides.end ?? Option.none(),
  query: overrides.query ?? Option.none(),
  issueId: overrides.issueId ?? Option.none(),
  limit: overrides.limit ?? 25,
  cursor: overrides.cursor ?? Option.none(),
})

const makeSelectOptions = (overrides: Partial<IssueEventOptions> = {}): IssueEventOptions => ({
  eventId: overrides.eventId ?? Option.none(),
  environment: overrides.environment ?? Option.none(),
  release: overrides.release ?? Option.none(),
  start: overrides.start ?? Option.none(),
  end: overrides.end ?? Option.none(),
  query: overrides.query ?? Option.none(),
})

withTestPostgresLayer(
  "EventStore 正文与索引分离、重复拦截及缺失语义不变量",
  eventStoreLayer,
  (test) => {
    test.effect(
      "写入同时落索引与压缩正文，保留 raw 扩展字段，重复写入报错，跨项目独立且 user_key 按优先级投影",
      () =>
        Effect.gen(function* () {
          const store = yield* EventStore
          const p1 = projectId("301")
          const p2 = projectId("302")
          const gid = issueId("a01")

          const primary = makeProjectEvent({
            projectId: p1,
            eventId: eventId(1),
            timestamp: 1_700_000_100,
            environment: "prod",
            release: "1.0.0",
            user: { id: "u-1", username: "alice", email: "a@example.com", ip_address: "1.2.3.4" },
            extraRaw: { custom_sdk_field: { kept: true }, version: RAW_EVENT_VERSION },
          })
          yield* store.insert(primary, makeMetadata({ issueId: gid, receivedAt: 1_700_000_110 }))

          const dupExit = yield* Effect.exit(
            store.insert(primary, makeMetadata({ issueId: gid, receivedAt: 1_700_000_120 })),
          )
          assert.isTrue(Exit.isFailure(dupExit))
          if (Exit.isFailure(dupExit)) {
            const failure = dupExit.cause.reasons.find((reason) => reason._tag === "Fail")
            assert.strictEqual(
              failure !== undefined && "_tag" in failure.error ? failure.error._tag : undefined,
              "DuplicateEvent",
            )
          }

          const otherProject = makeProjectEvent({
            projectId: p2,
            eventId: eventId(1),
            timestamp: 1_700_000_100,
            user: { email: "bob@example.com", ip_address: "5.6.7.8" },
          })
          yield* store.insert(
            otherProject,
            makeMetadata({ issueId: gid, receivedAt: 1_700_000_115 }),
          )

          const idOnly = makeProjectEvent({
            projectId: p1,
            eventId: eventId(2),
            timestamp: 1_700_000_101,
            user: { id: "u-2", ip_address: "8.8.8.8" },
          })
          const ipOnly = makeProjectEvent({
            projectId: p1,
            eventId: eventId(3),
            timestamp: 1_700_000_102,
            user: { ip_address: "9.9.9.9" },
          })
          yield* store.insert(idOnly, makeMetadata({ issueId: gid, receivedAt: 1_700_000_116 }))
          yield* store.insert(ipOnly, makeMetadata({ issueId: gid, receivedAt: 1_700_000_117 }))

          const stored = yield* store.get(p1, eventId(1))
          assert.strictEqual(stored.issue_id, gid)
          assert.deepStrictEqual(stored.raw.custom_sdk_field, { kept: true })
          assert.strictEqual(stored.raw.version, RAW_EVENT_VERSION)

          const p1Page = yield* store.list(p1, makeListOptions({ limit: 10 }))
          const userKeys = new Map(
            p1Page.items.map((item) => [item.event_id, Option.getOrUndefined(item.user_key)]),
          )
          assert.strictEqual(userKeys.get(eventId(1)), "alice")
          assert.strictEqual(userKeys.get(eventId(2)), "u-2")
          assert.strictEqual(userKeys.get(eventId(3)), "9.9.9.9")

          const p2Page = yield* store.list(p2, makeListOptions({ limit: 10 }))
          assert.deepStrictEqual(p2Page.items[0]?.user_key, Option.some("bob@example.com"))
        }),
    )

    test.effect(
      "正文缺失时 get 与 selectIssueEvent 返回 NotFound 不降级，list 仍可读摘要，writeBody 可回写恢复",
      () =>
        Effect.gen(function* () {
          const store = yield* EventStore
          const db = yield* Db
          const p1 = projectId("303")
          const gid = issueId("a02")
          const eid = eventId(10)

          const original = makeProjectEvent({
            projectId: p1,
            eventId: eid,
            timestamp: 1_700_001_000,
            extraRaw: { revision: "v1" },
          })
          yield* store.insert(original, makeMetadata({ issueId: gid, receivedAt: 1_700_001_010 }))

          yield* db
            .delete(eventNodes)
            .where(and(eq(eventNodes.projectId, p1), eq(eventNodes.eventId, eid)))
            .pipe(Effect.orDie)

          const getExit = yield* Effect.exit(store.get(p1, eid))
          assert.isTrue(Exit.isFailure(getExit))
          if (Exit.isFailure(getExit)) {
            const failure = getExit.cause.reasons.find((reason) => reason._tag === "Fail")
            assert.strictEqual(
              failure !== undefined && "code" in failure.error ? failure.error.code : undefined,
              "NotFound",
            )
          }

          const selectExit = yield* Effect.exit(
            store.selectIssueEvent(p1, gid, makeSelectOptions({ eventId: Option.some(eid) })),
          )
          assert.isTrue(Exit.isFailure(selectExit))

          const listed = yield* store.list(p1, makeListOptions({ issueId: Option.some(gid) }))
          assert.strictEqual(listed.items.length, 1)
          assert.strictEqual(listed.items[0]?.event_id, eid)

          const restored = makeProjectEvent({
            projectId: p1,
            eventId: eid,
            timestamp: 1_700_001_000,
            extraRaw: { revision: "v2-restored" },
          })
          yield* store.writeBody(restored, 1_700_001_020)

          const recovered = yield* store.get(p1, eid)
          assert.deepStrictEqual(recovered.raw.revision, "v2-restored")
        }),
    )
  },
)

withTestPostgresLayer(
  "EventStore 游标分页、事件前后导航与接收时间保留清理不变量",
  eventStoreLayer,
  (test) => {
    test.effect(
      "list 按 received_at 游标分页不重不漏，selectIssueEvent 按 (timestamp, event_id) 稳定导航",
      () =>
        Effect.gen(function* () {
          const store = yield* EventStore
          const p1 = projectId("304")
          const gid = issueId("a03")

          const entries = [
            { eid: eventId(21), ts: 1_700_002_100, receivedAt: 1_700_002_110 },
            { eid: eventId(22), ts: 1_700_002_200, receivedAt: 1_700_002_200 },
            { eid: eventId(23), ts: 1_700_002_200, receivedAt: 1_700_002_200 },
            { eid: eventId(24), ts: 1_700_002_300, receivedAt: 1_700_002_310 },
            { eid: eventId(25), ts: 1_700_002_400, receivedAt: 1_700_002_410 },
          ]
          for (const item of entries) {
            yield* store.insert(
              makeProjectEvent({ projectId: p1, eventId: item.eid, timestamp: item.ts }),
              makeMetadata({ issueId: gid, receivedAt: item.receivedAt }),
            )
          }

          const full = yield* store.list(p1, makeListOptions({ limit: 50 }))
          assert.strictEqual(full.items.length, 5)

          const paged: EventSummary[] = []
          let cursor: Option.Option<Cursor> = Option.none()
          for (let guard = 0; guard < 10; guard += 1) {
            const page = yield* store.list(p1, makeListOptions({ limit: 2, cursor }))
            paged.push(...page.items)
            if (Option.isNone(page.nextCursor)) break
            cursor = page.nextCursor
          }
          assert.deepStrictEqual(
            paged.map((item) => item.event_id),
            full.items.map((item) => item.event_id),
          )

          const halfOpen = yield* store.list(
            p1,
            makeListOptions({
              start: Option.some(1_700_002_200),
              end: Option.some(1_700_002_400),
            }),
          )
          assert.deepStrictEqual(
            new Set(halfOpen.items.map((item) => item.event_id)),
            new Set([eventId(22), eventId(23), eventId(24)]),
          )

          const middle = yield* store.selectIssueEvent(
            p1,
            gid,
            makeSelectOptions({ eventId: Option.some(eventId(22)) }),
          )
          assert.strictEqual(Option.getOrUndefined(middle.first)?.eventId, eventId(21))
          assert.strictEqual(Option.getOrUndefined(middle.latest)?.eventId, eventId(25))
          assert.strictEqual(Option.getOrUndefined(middle.selected)?.event.event_id, eventId(22))
          assert.deepStrictEqual(middle.previous, Option.some(eventId(21)))
          assert.deepStrictEqual(middle.next, Option.some(eventId(23)))
        }),
    )

    test.effect("prune 按接收时间 received_at 分批半开区间清理，不受客户端事件时间偏移影响", () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const db = yield* Db
        const p1 = projectId("305")
        const gid = issueId("a04")
        const cutoff = 1_700_050_000

        const expired = [31, 32, 33, 34, 35].map((index) => ({
          eid: eventId(index),
          ts: cutoff + 86_400,
          receivedAt: cutoff - index,
        }))
        const atBoundary = { eid: eventId(36), ts: cutoff - 86_400 * 365, receivedAt: cutoff }
        const freshWithOldClientClock = {
          eid: eventId(37),
          ts: cutoff - 86_400 * 365,
          receivedAt: cutoff + 10,
        }

        for (const item of [...expired, atBoundary, freshWithOldClientClock]) {
          yield* store.insert(
            makeProjectEvent({ projectId: p1, eventId: item.eid, timestamp: item.ts }),
            makeMetadata({ issueId: gid, receivedAt: item.receivedAt }),
          )
        }

        const removed = yield* store.prune(toDate(cutoff), 2)
        assert.deepStrictEqual(removed, { events: 5, nodes: 5 })

        const remainingEvents = yield* db
          .select({ eventId: events.eventId })
          .from(events)
          .pipe(Effect.orDie)
        const remainingNodes = yield* db
          .select({ eventId: eventNodes.eventId })
          .from(eventNodes)
          .pipe(Effect.orDie)

        assert.deepStrictEqual(
          new Set(remainingEvents.map((row) => row.eventId)),
          new Set([atBoundary.eid, freshWithOldClientClock.eid]),
        )
        assert.deepStrictEqual(
          new Set(remainingNodes.map((row) => row.eventId)),
          new Set([atBoundary.eid, freshWithOldClientClock.eid]),
        )
      }),
    )
  },
)
