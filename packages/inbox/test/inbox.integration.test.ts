import { assert } from "@effect/vitest"
import { EventIdSchema, type EventId, type ProjectEvent } from "@watchpost/events/interfaces"
import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import { Database, Db, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { EventPayload } from "../src/event-payload.ts"
import { IngestQueue } from "../src/inbox.ts"
import { OutcomeStore } from "../src/outcome.ts"
import { postgres as inboxPostgres } from "../src/postgres/layer.ts"
import { ingestOutcomes } from "../src/postgres/outcome-schema.ts"
import { postgres as outcomesPostgres } from "../src/postgres/outcomes.ts"
import { inbox } from "../src/postgres/schema.ts"

const combinedLayer = Layer.merge(inboxPostgres, outcomesPostgres)

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const inTx = <A, E>(effect: Effect.Effect<A, E, Db>) =>
  Database.use((database) => database.transaction(effect))

const makePayload = (options: {
  readonly projectId?: ProjectId
  readonly eventId: EventId
  readonly timestamp?: number
  readonly receivedAt?: number
  readonly message?: string
  readonly configRevision?: number
}): EventPayload => {
  const pid = options.projectId ?? projectId("101")
  const timestamp = options.timestamp ?? 1_700_000_100
  const message = options.message ?? "boom"
  const raw = {
    type: "error",
    event_id: options.eventId,
    timestamp,
    level: "error",
    message: { formatted: message },
  }
  const event: ProjectEvent = {
    project_id: pid,
    event: {
      type: "error",
      event_id: options.eventId,
      timestamp,
      level: "error",
      message: { formatted: message },
    },
    raw,
  }
  return {
    version: 1,
    event,
    receivedAt: options.receivedAt ?? 1_700_000_200,
    configRevision: options.configRevision ?? 1,
  }
}

const decodeFailure = Schema.decodeEffect(Schema.fromJsonString(FailureSchema))

const claimOnce = Effect.fnUntraced(function* () {
  const queue = yield* IngestQueue
  return yield* queue.claim(60)
})

withTestPostgresLayer("IngestQueue 幂等去重、并发租约与令牌保护不变量", combinedLayer, (test) => {
  test.effect("重复接收同项目同 eventId 不覆盖首次任务，跨项目同 eventId 独立入队", () =>
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const p1 = projectId("101")
      const p2 = projectId("102")
      const eid = eventId(1)

      yield* queue.insert(
        makePayload({
          projectId: p1,
          eventId: eid,
          receivedAt: 1_700_000_100,
          message: "首次报文",
          configRevision: 1,
        }),
      )
      yield* queue.insert(
        makePayload({
          projectId: p1,
          eventId: eid,
          receivedAt: 1_700_000_999,
          message: "重复覆盖报文",
          configRevision: 2,
        }),
      )
      yield* queue.insert(
        makePayload({
          projectId: p2,
          eventId: eid,
          receivedAt: 1_700_000_500,
          message: "另一项目同 eventId",
          configRevision: 1,
        }),
      )

      const first = yield* queue.claim(60)
      const second = yield* queue.claim(60)
      const third = yield* queue.claim(60)

      assert.isTrue(Option.isSome(first))
      assert.isTrue(Option.isSome(second))
      assert.isTrue(Option.isNone(third))

      if (Option.isSome(first) && Option.isSome(second)) {
        const claimed = [first.value, second.value]
        const p1Delivery = claimed.find((item) => item.payload.event.project_id === p1)
        const p2Delivery = claimed.find((item) => item.payload.event.project_id === p2)
        assert.isDefined(p1Delivery)
        assert.isDefined(p2Delivery)
        assert.strictEqual(p1Delivery.payload.receivedAt, 1_700_000_100)
        assert.strictEqual(p1Delivery.payload.configRevision, 1)
        assert.strictEqual(p1Delivery.payload.event.event.message?.formatted, "首次报文")
        assert.strictEqual(p2Delivery.payload.event.event.message?.formatted, "另一项目同 eventId")
      }
    }),
  )

  test.effect("6 个并发消费者抢占 5 条任务不重复领取，多余消费者返回 None", () =>
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      for (const index of [1, 2, 3, 4, 5]) {
        yield* queue.insert(makePayload({ eventId: eventId(10 + index) }))
      }

      const claimed = yield* Effect.forEach([0, 1, 2, 3, 4, 5], () => claimOnce(), {
        concurrency: 6,
      })
      const deliveries = claimed.flatMap((entry) => (Option.isSome(entry) ? [entry.value] : []))
      const emptyCount = claimed.filter((entry) => Option.isNone(entry)).length

      assert.strictEqual(deliveries.length, 5)
      assert.strictEqual(emptyCount, 1)
      assert.strictEqual(new Set(deliveries.map((item) => item.id)).size, 5)
      assert.strictEqual(new Set(deliveries.map((item) => item.token)).size, 5)
    }),
  )

  test.effect("租约到期后新消费者可接管并换发新令牌，旧令牌无法完成、失败或耗尽任务", () =>
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const db = yield* Db

      yield* queue.insert(makePayload({ eventId: eventId(20) }))
      const initial = yield* queue.claim(30)
      assert.isTrue(Option.isSome(initial))
      if (Option.isNone(initial)) return

      const stale = initial.value
      assert.strictEqual(stale.attempts, 1)

      yield* db
        .update(inbox)
        .set({ leaseUntil: sql`now() - interval '1 second'` })
        .where(eq(inbox.id, stale.id))
        .pipe(Effect.orDie)

      const expiredComplete = yield* inTx(queue.complete(stale))
      assert.isFalse(expiredComplete, "租约已过期时 complete 必须返回 false")

      const takenOver = yield* queue.claim(30)
      assert.isTrue(Option.isSome(takenOver))
      if (Option.isNone(takenOver)) return

      const fresh = takenOver.value
      assert.strictEqual(fresh.id, stale.id)
      assert.strictEqual(fresh.attempts, 2)
      assert.notStrictEqual(fresh.token, stale.token)

      assert.isFalse(yield* inTx(queue.complete(stale)))
      assert.isFalse(
        yield* queue.fail(stale, {
          retryAfter: Option.none(),
          failure: new CorruptError({ reason: "旧消费者误判" }),
        }),
      )
      assert.isFalse(yield* queue.exhaust(stale))

      const [stillOwned] = yield* db
        .select()
        .from(inbox)
        .where(eq(inbox.id, fresh.id))
        .pipe(Effect.orDie)
      assert.strictEqual(stillOwned?.state, "processing")
      assert.strictEqual(stillOwned?.leaseToken, fresh.token)
      assert.isNull(stillOwned?.lastError)

      assert.isTrue(yield* inTx(queue.complete(fresh)))

      const [completedRow] = yield* db
        .select()
        .from(inbox)
        .where(eq(inbox.id, fresh.id))
        .pipe(Effect.orDie)
      assert.isDefined(completedRow)
      assert.strictEqual(completedRow.state, "completed")
      assert.isNull(completedRow.leaseToken)
      assert.isNull(completedRow.leaseUntil)
      assert.isNull(completedRow.lastError)
    }),
  )

  test.effect("fail 退避重试在到期前不可被领，exhaust 只改终态并保留最后一次真实错误", () =>
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const db = yield* Db

      yield* queue.insert(makePayload({ eventId: eventId(30) }))
      const first = yield* queue.claim(30)
      if (Option.isNone(first)) {
        assert.fail("首次领取任务失败")
      }

      const failed = yield* queue.fail(first.value, {
        retryAfter: Option.some(120),
        failure: new UnavailableError({ reason: "下游短暂不可用" }),
      })
      assert.isTrue(failed)

      const beforeBackoff = yield* queue.claim(30)
      assert.isTrue(Option.isNone(beforeBackoff), "退避窗口未到前不应被再次领取")

      yield* db
        .update(inbox)
        .set({ availableAt: sql`now() - interval '1 second'` })
        .where(eq(inbox.id, first.value.id))
        .pipe(Effect.orDie)

      const second = yield* queue.claim(30)
      if (Option.isNone(second)) {
        assert.fail("退避到期后应可重新领取")
      }
      assert.strictEqual(second.value.attempts, 2)

      assert.isTrue(yield* queue.exhaust(second.value))

      const [row] = yield* db
        .select()
        .from(inbox)
        .where(eq(inbox.id, second.value.id))
        .pipe(Effect.orDie)
      assert.isDefined(row)
      assert.strictEqual(row.state, "failed")
      assert.isNull(row.leaseToken)
      assert.isNull(row.leaseUntil)
      assert.isNotNull(row.lastError)
      const parsed = yield* decodeFailure(row.lastError).pipe(Effect.orDie)
      assert.strictEqual(parsed.code, "Unavailable")
    }),
  )

  test.effect("队列混入损坏载荷时自动标为 failed 并继续领取后续合法任务", () =>
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const db = yield* Db

      const corruptEventId = eventId(40)
      const validEventId = eventId(41)

      yield* db
        .execute(
          sql`INSERT INTO ingest_inbox (project_id, event_id, payload, received_at, state, available_at)
              VALUES ('101', ${corruptEventId}, '{"version":999,"broken":true}'::jsonb, now() - interval '10 seconds', 'pending', now() - interval '10 seconds')`,
        )
        .pipe(Effect.orDie)

      yield* queue.insert(makePayload({ eventId: validEventId, message: "后续合法任务" }))

      const claimed = yield* queue.claim(60)
      assert.isTrue(Option.isSome(claimed))
      if (Option.isSome(claimed)) {
        assert.strictEqual(claimed.value.payload.event.event.event_id, validEventId)
      }

      const [corruptRow] = yield* db
        .select()
        .from(inbox)
        .where(eq(inbox.eventId, corruptEventId))
        .pipe(Effect.orDie)
      assert.isDefined(corruptRow)
      assert.strictEqual(corruptRow.state, "failed")
      assert.isNull(corruptRow.leaseToken)
      assert.isNotNull(corruptRow.lastError)
      const parsed = yield* decodeFailure(corruptRow.lastError).pipe(Effect.orDie)
      assert.strictEqual(parsed.code, "Corrupt")
    }),
  )

  test.effect(
    "prune 按半开区间只清理过期的 completed 与 failed 行，保留边界行及 pending/processing 行",
    () =>
      Effect.gen(function* () {
        const queue = yield* IngestQueue
        const db = yield* Db
        const cutoff = 1_700_100_000

        const ids = {
          completedExpired: eventId(50),
          failedExpired: eventId(51),
          completedAtBoundary: eventId(52),
          pendingExpired: eventId(53),
          processingExpired: eventId(54),
        }

        for (const eid of Object.values(ids)) {
          yield* queue.insert(makePayload({ eventId: eid }))
        }

        yield* db
          .update(inbox)
          .set({ state: "completed", availableAt: toDate(cutoff - 10) })
          .where(eq(inbox.eventId, ids.completedExpired))
          .pipe(Effect.orDie)
        yield* db
          .update(inbox)
          .set({ state: "failed", availableAt: toDate(cutoff - 5) })
          .where(eq(inbox.eventId, ids.failedExpired))
          .pipe(Effect.orDie)
        yield* db
          .update(inbox)
          .set({ state: "completed", availableAt: toDate(cutoff) })
          .where(eq(inbox.eventId, ids.completedAtBoundary))
          .pipe(Effect.orDie)
        yield* db
          .update(inbox)
          .set({ state: "pending", availableAt: toDate(cutoff - 100) })
          .where(eq(inbox.eventId, ids.pendingExpired))
          .pipe(Effect.orDie)
        yield* db
          .update(inbox)
          .set({ state: "processing", availableAt: toDate(cutoff - 100) })
          .where(eq(inbox.eventId, ids.processingExpired))
          .pipe(Effect.orDie)

        const removed = yield* queue.prune(toDate(cutoff))
        assert.strictEqual(removed, 2)

        const remaining = yield* db
          .select({ eventId: inbox.eventId })
          .from(inbox)
          .pipe(Effect.orDie)
        const remainingSet = new Set(remaining.map((row) => row.eventId))
        assert.isFalse(remainingSet.has(ids.completedExpired))
        assert.isFalse(remainingSet.has(ids.failedExpired))
        assert.isTrue(remainingSet.has(ids.completedAtBoundary))
        assert.isTrue(remainingSet.has(ids.pendingExpired))
        assert.isTrue(remainingSet.has(ids.processingExpired))
      }),
  )
})

withTestPostgresLayer("OutcomeStore 用量口径与半开时间边界不变量", combinedLayer, (test) => {
  test.effect("acceptedCount、usage 与 prune 均遵循半开区间，usage 只聚合四类展示结果", () =>
    Effect.gen(function* () {
      const outcomes = yield* OutcomeStore
      const db = yield* Db
      const p1 = projectId("201")
      const p2 = projectId("202")
      const base = 1_700_200_800

      yield* outcomes.record(p1, base, [
        {
          eventId: Option.some(eventId(60)),
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: 2,
        },
        {
          eventId: Option.none(),
          category: "error",
          outcome: "filtered",
          reason: Option.some("legacy"),
          quantity: 5,
        },
        {
          eventId: Option.none(),
          category: "error",
          outcome: "rate_limited",
          reason: Option.some("project_quota"),
          quantity: 3,
        },
      ])
      yield* outcomes.record(p1, base + 1800, [
        {
          eventId: Option.none(),
          category: "error",
          outcome: "client_discard",
          reason: Option.some("queue_overflow"),
          quantity: 4,
        },
      ])
      yield* outcomes.record(p1, base + 3600, [
        {
          eventId: Option.some(eventId(61)),
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: 10,
        },
      ])
      yield* outcomes.record(p2, base, [
        {
          eventId: Option.some(eventId(62)),
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: 7,
        },
      ])

      const countInHour = yield* outcomes.acceptedCount(p1, base, base + 3600)
      assert.strictEqual(countInHour, 2, "acceptedCount 应为半开区间 [start, end) 且只计当前项目")

      const buckets = yield* outcomes.usage(p1, {
        start: base,
        end: base + 3600,
        bucketSeconds: 3600,
      })
      assert.strictEqual(buckets.length, 1)
      assert.strictEqual(buckets[0]?.accepted, 2)
      assert.strictEqual(buckets[0]?.rate_limited, 3)
      assert.strictEqual(buckets[0]?.invalid, 0)
      assert.strictEqual(buckets[0]?.client_discard, 4)

      const removed = yield* outcomes.prune(toDate(base + 1800))
      assert.strictEqual(
        removed,
        4,
        "prune 应按严格小于 before 清理，不误删恰好等于 before 的边界行",
      )

      const left = yield* db
        .select({ receivedAt: ingestOutcomes.receivedAt })
        .from(ingestOutcomes)
        .pipe(Effect.orDie)
      assert.strictEqual(left.length, 2)
      assert.isTrue(left.every((row) => row.receivedAt.getTime() >= (base + 1800) * 1000))
    }),
  )
})
