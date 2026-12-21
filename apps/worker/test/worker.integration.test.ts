import { assert, describe } from "@effect/vitest"
import { EventIdSchema, type EventId, type ProjectEvent } from "@watchpost/events/interfaces"
import { eventNodes } from "@watchpost/eventstore/db/schema"
import { EventStore } from "@watchpost/eventstore/service"
import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import type { EventPayload } from "@watchpost/inbox"
import { IngestQueue, OutcomeStore } from "@watchpost/inbox/service"
import { IssueIdSchema } from "@watchpost/issues"
import { IssueStore, type IssueDetailOptions } from "@watchpost/issues/service"
import { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { ReleaseStore } from "@watchpost/releases/service"
import { decodeJson, expectSome, makeDecoder, waitUntil } from "@watchpost/testing/effect"
import { queryRows, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Deferred, Effect, Layer, Option, References, Schema } from "effect"

import { consumer } from "../src/consumer.ts"
import { EventManager } from "../src/event_manager.ts"
import { workerStoresLayer } from "../src/layer.ts"

const storageLayer = Layer.merge(
  workerStoresLayer({ artifactsRetentionDays: 30 }),
  Layer.succeed(References.MinimumLogLevel, "Error"),
)
const workerLayer = Layer.provideMerge(EventManager.layer, storageLayer)

const projectId = makeDecoder(ProjectIdSchema)
const decodeEventId = makeDecoder(EventIdSchema)
const issueId = makeDecoder(IssueIdSchema)
const eventId = (index: number): EventId => decodeEventId(index.toString(16).padStart(32, "0"))

const ORG_ID = "019845e1-682f-4b02-a706-3b2422d13e01"

const defaultDetailOptions: IssueDetailOptions = {
  environment: Option.none(),
  release: Option.none(),
  trend: Option.none(),
  start: Option.none(),
  end: Option.none(),
}

const seedProject = Effect.fnUntraced(function* (id: ProjectId, slug: string) {
  const db = yield* Db
  yield* db.insert(projects).values({ id, organizationId: ORG_ID, slug }).pipe(Effect.orDie)
})

const makeProjectEvent = (options: {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly timestamp: number
  readonly release?: string
  readonly message?: string
  readonly extraRaw?: Record<string, unknown>
}): ProjectEvent => {
  const baseEvent = {
    type: "error" as const,
    event_id: options.eventId,
    timestamp: options.timestamp,
    level: "error" as const,
    environment: "prod",
    ...(options.release !== undefined ? { release: options.release } : {}),
    message: { formatted: options.message ?? "TypeError: worker test" },
  }
  return {
    project_id: options.projectId,
    event: baseEvent,
    raw: { ...baseEvent, ...options.extraRaw },
  }
}

const makePayload = (event: ProjectEvent, receivedAt: number): EventPayload => ({
  version: 1,
  event,
  receivedAt,
  configRevision: 1,
})

const InboxRowSchema = Schema.Struct({
  state: Schema.String,
  attempts: Schema.Int,
  leaseToken: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
})

const OutcomeRowSchema = Schema.Struct({
  outcome: Schema.String,
  reason: Schema.NullOr(Schema.String),
})

const ActionTypeSchema = Schema.Struct({ type: Schema.String })
const TokenRowSchema = Schema.Struct({ token: Schema.String })

const readInboxRow = (eid: EventId) =>
  queryRows(
    sql`SELECT state, attempts, lease_token AS "leaseToken", last_error AS "lastError"
        FROM ingest_inbox WHERE event_id = ${eid}`,
    InboxRowSchema,
  ).pipe(Effect.map(([row]) => Option.fromUndefinedOr(row)))

const readOutcomesForEvent = (eid: EventId) =>
  queryRows(
    sql`SELECT outcome, reason FROM ingest_outcomes WHERE event_id = ${eid}`,
    OutcomeRowSchema,
  )

const waitForInboxState = (eid: EventId, predicate: (row: typeof InboxRowSchema.Type) => boolean) =>
  waitUntil(
    `inbox(${eid}) 状态满足条件`,
    Effect.map(readInboxRow(eid), (row) => Option.filter(row, predicate)),
    { intervalMs: 25 },
  )

const waitForOutcomes = (eid: EventId, expectedLength: number) =>
  waitUntil(
    `outcome(${eid}) 达到 ${String(expectedLength)} 条`,
    Effect.map(readOutcomesForEvent(eid), (rows) =>
      rows.length >= expectedLength ? Option.some(rows) : Option.none(),
    ),
    { intervalMs: 25 },
  )

withTestPostgresLayer("Worker EventManager 与 consumer 集成不变量", workerLayer, (test) => {
  describe("EventManager 接入幂等、重复回滚与并发提交", () => {
    test.effect("首次保存原子落库并确认 inbox；重复 event_id 回滚业务计数且回写缺失正文", () =>
      Effect.gen(function* () {
        const manager = yield* EventManager
        const queue = yield* IngestQueue
        const issues = yield* IssueStore
        const releases = yield* ReleaseStore
        const events = yield* EventStore
        const db = yield* Db
        const pid = projectId("501")
        yield* seedProject(pid, "worker-web")

        const eid = eventId(1)
        const ts = 1_700_300_100
        const firstEvent = makeProjectEvent({
          projectId: pid,
          eventId: eid,
          timestamp: ts,
          release: "1.0.0",
          extraRaw: { marker: "initial" },
        })

        yield* queue.insert(makePayload(firstEvent, ts + 1))
        const claimed = expectSome(yield* queue.claim(60), "领取待处理事件失败")

        const firstResult = yield* manager.save(firstEvent, {
          receivedAt: ts + 1,
          configRevision: 1,
          projectRoot: Option.none(),
          complete: Option.some(queue.complete(claimed)),
        })
        assert.strictEqual(firstResult.kind, "stored")
        if (firstResult.kind !== "stored") return

        const inboxAfterFirst = expectSome(yield* readInboxRow(eid))
        assert.strictEqual(inboxAfterFirst.state, "completed")
        assert.isNull(inboxAfterFirst.leaseToken)

        yield* db
          .delete(eventNodes)
          .where(and(eq(eventNodes.projectId, pid), eq(eventNodes.eventId, eid)))
          .pipe(Effect.orDie)

        const replayEvent = makeProjectEvent({
          projectId: pid,
          eventId: eid,
          timestamp: ts,
          release: "1.0.0",
          extraRaw: { marker: "replayed-body" },
        })
        const duplicateResult = yield* manager.save(replayEvent, {
          receivedAt: ts + 5,
          configRevision: 1,
          projectRoot: Option.none(),
          complete: Option.none(),
        })
        assert.deepStrictEqual(duplicateResult, { kind: "duplicate", eventId: eid })

        const issue = yield* issues.get(pid, issueId(firstResult.issueId), defaultDetailOptions)
        assert.strictEqual(issue.count, 1, "重复事件回滚后 Issue 计数必须仍为 1")

        assert.strictEqual(expectSome(yield* releases.detail(pid, "1.0.0")).new_groups, 1)

        const actionRows = yield* queryRows(
          sql`SELECT type FROM issue_action_log WHERE issue_id = ${firstResult.issueId}::uuid ORDER BY id`,
          ActionTypeSchema,
        )
        assert.deepStrictEqual(
          actionRows.map((row) => row.type),
          ["event_counted", "issue_created"],
        )

        const restored = yield* events.get(pid, eid)
        assert.deepStrictEqual(restored.raw.marker, "replayed-body")
      }),
    )

    test.effect("并发重复保存同一 event_id（模拟双租约竞争）只记一次计数且 inbox 与正文一致", () =>
      Effect.gen(function* () {
        const manager = yield* EventManager
        const queue = yield* IngestQueue
        const issues = yield* IssueStore
        const events = yield* EventStore
        const db = yield* Db
        const pid = projectId("502")
        yield* seedProject(pid, "worker-race")

        const eid = eventId(2)
        const ts = 1_700_300_200
        const ev = makeProjectEvent({
          projectId: pid,
          eventId: eid,
          timestamp: ts,
          release: "1.0.0",
        })

        yield* queue.insert(makePayload(ev, ts + 1))
        const firstClaim = expectSome(yield* queue.claim(30), "首次领取失败")

        yield* db
          .execute(
            sql`UPDATE ingest_inbox SET lease_until = now() - interval '1 second' WHERE id = ${firstClaim.id}::uuid`,
          )
          .pipe(Effect.orDie)

        const secondClaim = expectSome(yield* queue.claim(30), "租约超时后二次领取失败")

        const [firstResult, secondResult] = yield* Effect.forEach(
          [firstClaim, secondClaim],
          (delivery) =>
            manager.save(ev, {
              receivedAt: ts + 1,
              configRevision: 1,
              projectRoot: Option.none(),
              complete: Option.some(queue.complete(delivery)),
            }),
          { concurrency: 2 },
        )

        assert.strictEqual(firstResult?.kind, "lease_lost")
        assert.strictEqual(secondResult?.kind, "stored")
        if (secondResult?.kind !== "stored") {
          assert.fail("有效租约提交未产生 stored 结果")
        }
        const issue = yield* issues.get(pid, issueId(secondResult.issueId), defaultDetailOptions)
        assert.strictEqual(issue.count, 1)
        assert.strictEqual(expectSome(yield* readInboxRow(eid)).state, "completed")
        assert.strictEqual((yield* events.get(pid, eid)).event.event_id, eid)
      }),
    )
  })

  describe("consumer 重试退避、终态失败、耗尽保留与租约失效放弃", () => {
    test.effect("可重试错误退避后重试成功，不可重试错误立即终态并记 outcome", () =>
      Effect.gen(function* () {
        const queue = yield* IngestQueue
        const outcomes = yield* OutcomeStore
        const db = yield* Db
        const pid = projectId("601")

        const transientEid = eventId(101)
        const corruptEid = eventId(102)
        const attemptsByEvent = new Map<string, number>()

        const fakeManager = Layer.succeed(
          EventManager,
          EventManager.of({
            save: (event, options) =>
              Effect.gen(function* () {
                const eid = event.event.event_id
                const attempt = (attemptsByEvent.get(eid) ?? 0) + 1
                attemptsByEvent.set(eid, attempt)
                if (eid === corruptEid) {
                  return yield* new CorruptError({ reason: "不可恢复的格式损坏" })
                }
                if (eid === transientEid && attempt === 1) {
                  return yield* new UnavailableError({ reason: "临时数据库抖动" })
                }
                yield* Option.getOrElse(options.complete, () => Effect.succeed(true)).pipe(
                  Effect.provideService(Db, db),
                )
                return {
                  kind: "stored",
                  eventId: eid,
                  issueId: "019845e1-682f-4b02-a706-3b2422d13f01",
                }
              }),
          }),
        )

        yield* queue.insert(
          makePayload(
            makeProjectEvent({ projectId: pid, eventId: transientEid, timestamp: 1_700_400_100 }),
            1_700_400_101,
          ),
        )
        yield* queue.insert(
          makePayload(
            makeProjectEvent({ projectId: pid, eventId: corruptEid, timestamp: 1_700_400_102 }),
            1_700_400_103,
          ),
        )

        const runner = consumer({
          concurrency: 1,
          leaseSeconds: 30,
          maxAttempts: 3,
          pollMilliseconds: 20,
          retryBackoffCapSeconds: 60,
        }).pipe(
          Layer.provide(fakeManager),
          Layer.provide(Layer.succeed(IngestQueue, queue)),
          Layer.provide(Layer.succeed(OutcomeStore, outcomes)),
        )

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* Layer.build(runner)

            const failedCorrupt = yield* waitForInboxState(
              corruptEid,
              (row) => row.state === "failed",
            )
            assert.strictEqual(failedCorrupt.attempts, 1)
            const corruptOutcomes = yield* waitForOutcomes(corruptEid, 1)
            assert.deepStrictEqual(corruptOutcomes, [{ outcome: "invalid", reason: "Corrupt" }])

            const pendingRetry = yield* waitForInboxState(
              transientEid,
              (row) => row.state === "pending" && row.attempts === 1 && row.lastError !== null,
            )
            assert.isNotNull(pendingRetry.lastError)

            yield* db
              .execute(
                sql`UPDATE ingest_inbox SET available_at = now() - interval '1 second' WHERE event_id = ${transientEid}`,
              )
              .pipe(Effect.orDie)

            const completed = yield* waitForInboxState(
              transientEid,
              (row) => row.state === "completed",
            )
            assert.strictEqual(completed.attempts, 2)
            assert.isNull(completed.lastError)
          }),
        )
      }),
    )

    test.effect("超过 maxAttempts 走 exhaust 保留原 last_error 并记 attempts_exhausted", () =>
      Effect.gen(function* () {
        const queue = yield* IngestQueue
        const outcomes = yield* OutcomeStore
        const db = yield* Db
        const pid = projectId("602")
        const exhaustedEid = eventId(103)

        yield* queue.insert(
          makePayload(
            makeProjectEvent({ projectId: pid, eventId: exhaustedEid, timestamp: 1_700_400_200 }),
            1_700_400_201,
          ),
        )
        const priorError = yield* Schema.encodeEffect(Schema.fromJsonString(FailureSchema))(
          new UnavailableError({ reason: "最后一次真实上游故障" }),
        ).pipe(Effect.orDie)
        yield* db
          .execute(
            sql`UPDATE ingest_inbox
                SET attempts = 2, last_error = ${priorError}, state = 'pending', available_at = now() - interval '1 second'
                WHERE event_id = ${exhaustedEid}`,
          )
          .pipe(Effect.orDie)

        const fakeManager = Layer.succeed(
          EventManager,
          EventManager.of({
            save: (event) =>
              Effect.succeed({
                kind: "stored",
                eventId: event.event.event_id,
                issueId: "019845e1-682f-4b02-a706-3b2422d13f02",
              }),
          }),
        )

        const runner = consumer({
          concurrency: 1,
          leaseSeconds: 30,
          maxAttempts: 2,
          pollMilliseconds: 20,
          retryBackoffCapSeconds: 60,
        }).pipe(
          Layer.provide(fakeManager),
          Layer.provide(Layer.succeed(IngestQueue, queue)),
          Layer.provide(Layer.succeed(OutcomeStore, outcomes)),
        )

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* Layer.build(runner)

            const exhaustedRow = yield* waitForInboxState(
              exhaustedEid,
              (row) => row.state === "failed" && row.leaseToken === null,
            )
            assert.strictEqual(exhaustedRow.attempts, 3)
            assert.isNotNull(exhaustedRow.lastError)
            const parsed = yield* decodeJson(FailureSchema, exhaustedRow.lastError)
            assert.strictEqual(parsed.code, "Unavailable")
            const exhaustedOutcomes = yield* waitForOutcomes(exhaustedEid, 1)
            assert.deepStrictEqual(exhaustedOutcomes, [
              { outcome: "invalid", reason: "attempts_exhausted" },
            ])
          }),
        )
      }),
    )

    test.effect("租约被其他消费者接管时，旧消费者放弃结算且不覆盖新租约或误记 outcome", () =>
      Effect.gen(function* () {
        const queue = yield* IngestQueue
        const outcomes = yield* OutcomeStore
        const db = yield* Db
        const pid = projectId("603")
        const stolenEid = eventId(104)

        const stolenTokenReady = yield* Deferred.make<string>()
        const failSettled = yield* Deferred.make<boolean>()

        const observedQueue = IngestQueue.of({
          ...queue,
          fail: (delivery, options) =>
            queue
              .fail(delivery, options)
              .pipe(Effect.tap((applied) => Deferred.succeed(failSettled, applied))),
        })

        const fakeManager = Layer.succeed(
          EventManager,
          EventManager.of({
            save: () =>
              Effect.gen(function* () {
                const [row] = yield* queryRows(
                  sql`UPDATE ingest_inbox
                      SET lease_token = gen_random_uuid(), lease_until = now() + interval '60 seconds'
                      WHERE event_id = ${stolenEid}
                      RETURNING lease_token AS "token"`,
                  TokenRowSchema,
                  db,
                )
                assert.isDefined(row)
                yield* Deferred.succeed(stolenTokenReady, row.token)
                return yield* new CorruptError({ reason: "旧租约失主误报错误" })
              }),
          }),
        )

        yield* queue.insert(
          makePayload(
            makeProjectEvent({ projectId: pid, eventId: stolenEid, timestamp: 1_700_400_210 }),
            1_700_400_211,
          ),
        )

        const runner = consumer({
          concurrency: 1,
          leaseSeconds: 30,
          maxAttempts: 2,
          pollMilliseconds: 20,
          retryBackoffCapSeconds: 60,
        }).pipe(
          Layer.provide(fakeManager),
          Layer.provide(Layer.succeed(IngestQueue, observedQueue)),
          Layer.provide(Layer.succeed(OutcomeStore, outcomes)),
        )

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* Layer.build(runner)

            const stolenToken = yield* Deferred.await(stolenTokenReady)
            assert.isFalse(yield* Deferred.await(failSettled))

            const afterStolen = expectSome(yield* readInboxRow(stolenEid))
            assert.strictEqual(afterStolen.state, "processing")
            assert.strictEqual(afterStolen.leaseToken, stolenToken)
            assert.isNull(afterStolen.lastError, "租约失效后旧消费者绝不能写入 last_error")

            const stolenOutcomes = yield* readOutcomesForEvent(stolenEid)
            assert.strictEqual(
              stolenOutcomes.length,
              0,
              "租约失效后旧消费者绝不能误记 invalid outcome",
            )
          }),
        )
      }),
    )
  })
})
