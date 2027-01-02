import { randomUUID } from "node:crypto"

import { assert, describe } from "@effect/vitest"
import { AlertStore, alertHits, notificationOutbox } from "@watchpost/alerts/db"
import { artifactBlobs, artifactBundles } from "@watchpost/artifacts/db"
import { EventStore, eventNodes } from "@watchpost/eventstore/db"
import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import { IngestQueue, OutcomeStore, errorInbox, singleOutcome } from "@watchpost/inbox/db"
import { EventManager } from "@watchpost/ingest"
import { issueActionLog } from "@watchpost/issues/db"
import { Database, Db, toDate } from "@watchpost/postgres"
import { ReleaseStore, releases } from "@watchpost/releases/db"
import { decodeJson, expectDefined, expectSome } from "@watchpost/testing/effect"
import { makeProjectEvent } from "@watchpost/testing/events"
import { decodeIssueId, eventId, projectId } from "@watchpost/testing/ids"
import { countRows, inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { and, eq, sql } from "drizzle-orm"
import { DateTime, Deferred, Effect, Exit, Fiber, Layer, Option, Schema, Scope } from "effect"

import { pruneExpired } from "../src/pruner.ts"
import {
  ORG_ID,
  enqueue,
  eventConsumerLayer,
  fakeEventManager,
  getIssue,
  makePayload,
  readInboxRow,
  readOutcomesForProject,
  saveOptions,
  seedProject,
  storedResult,
  waitForInboxDeleted,
  waitForInboxState,
  waitForOutcomes,
  withEventConsumer,
  workerTestLayer,
} from "./worker-fixtures.ts"

const workerLayer = Layer.provideMerge(EventManager.layer, workerTestLayer)

withTestPostgresLayer("Worker EventManager 与 consumer 集成不变量", workerLayer, (test) => {
  describe("EventManager 接入幂等、重复回滚与并发提交", () => {
    test.effect("首次保存原子落库并确认 inbox；重复 event_id 回滚业务计数且回写缺失正文", () =>
      Effect.gen(function* () {
        const manager = yield* EventManager
        const queue = yield* IngestQueue
        const releasesStore = yield* ReleaseStore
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
        const [claimedRow] = yield* queue.claim("error", 60)
        const claimed = expectSome(Option.fromUndefinedOr(claimedRow), "领取待处理事件失败")

        const firstResult = yield* manager.save(
          firstEvent,
          saveOptions(ts + 1, Option.some(queue.complete("error", claimed))),
        )
        assert.strictEqual(firstResult.kind, "stored")
        if (firstResult.kind !== "stored") return

        assert.isTrue(Option.isNone(yield* readInboxRow(eid)))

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
        const duplicateResult = yield* manager.save(replayEvent, saveOptions(ts + 5))
        assert.deepStrictEqual(duplicateResult, { kind: "duplicate", eventId: eid })

        const issue = yield* getIssue(pid, firstResult.issueId)
        assert.strictEqual(issue.count, 1)

        assert.strictEqual(expectSome(yield* releasesStore.detail(pid, "1.0.0")).new_groups, 1)

        const actionRows = yield* db
          .select({ type: issueActionLog.type })
          .from(issueActionLog)
          .where(eq(issueActionLog.issueId, decodeIssueId(firstResult.issueId)))
          .orderBy(issueActionLog.id)
          .pipe(Effect.orDie)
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
        const [firstClaimRow] = yield* queue.claim("error", 30)
        const firstClaim = expectSome(Option.fromUndefinedOr(firstClaimRow), "首次领取失败")

        yield* db
          .update(errorInbox)
          .set({ leaseUntil: sql`now() - interval '1 second'` })
          .where(eq(errorInbox.id, firstClaim.id))
          .pipe(Effect.orDie)

        const [secondClaimRow] = yield* queue.claim("error", 30)
        const secondClaim = expectSome(
          Option.fromUndefinedOr(secondClaimRow),
          "租约超时后二次领取失败",
        )

        const [firstResult, secondResult] = yield* Effect.forEach(
          [firstClaim, secondClaim],
          (delivery) =>
            manager.save(ev, saveOptions(ts + 1, Option.some(queue.complete("error", delivery)))),
          { concurrency: 2 },
        )

        assert.strictEqual(firstResult?.kind, "lease_lost")
        assert.strictEqual(secondResult?.kind, "stored")
        if (secondResult?.kind !== "stored") {
          assert.fail("有效租约提交未产生 stored 结果")
        }
        const issue = yield* getIssue(pid, secondResult.issueId)
        assert.strictEqual(issue.count, 1)
        assert.isTrue(Option.isNone(yield* readInboxRow(eid)))
      }),
    )
  })

  describe("consumer 重试退避、终态失败、耗尽保留与租约失效放弃", () => {
    test.effect("可重试错误退避后重试成功，不可重试错误立即终态并记 outcome", () =>
      Effect.gen(function* () {
        const db = yield* Db
        const database = yield* Database
        const pid = projectId("601")

        const transientEid = eventId(101)
        const corruptEid = eventId(102)
        const attemptsByEvent = new Map<string, number>()

        const fakeManager = fakeEventManager((event, options) =>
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
            yield* database.transaction(
              Option.getOrElse(options.complete, () => Effect.succeed(true)),
            )
            return storedResult(event)
          }),
        )

        yield* enqueue(pid, transientEid, 1_700_400_100, 1_700_400_101)
        yield* enqueue(pid, corruptEid, 1_700_400_102, 1_700_400_103)

        yield* withEventConsumer(
          3,
          fakeManager,
          Effect.gen(function* () {
            const failedCorrupt = yield* waitForInboxState(
              corruptEid,
              (row) => row.state === "failed",
            )
            assert.strictEqual(failedCorrupt.attempts, 1)
            const corruptOutcomes = yield* waitForOutcomes(pid, 1)
            assert.deepStrictEqual(corruptOutcomes, [{ outcome: "invalid", reason: "Corrupt" }])

            const pendingRetry = yield* waitForInboxState(
              transientEid,
              (row) => row.state === "pending" && row.attempts === 1 && row.lastError !== null,
            )
            assert.isNotNull(pendingRetry.lastError)

            yield* db
              .update(errorInbox)
              .set({ availableAt: sql`now() - interval '1 second'` })
              .where(eq(errorInbox.eventId, transientEid))
              .pipe(Effect.orDie)

            yield* waitForInboxDeleted(transientEid)
            assert.strictEqual(attemptsByEvent.get(transientEid), 2)
          }),
        )
      }),
    )

    test.effect("超过 maxAttempts 走 exhaust 保留原 last_error 并记 attempts_exhausted", () =>
      Effect.gen(function* () {
        const db = yield* Db
        const pid = projectId("602")
        const exhaustedEid = eventId(103)

        yield* enqueue(pid, exhaustedEid, 1_700_400_200, 1_700_400_201)
        const priorError = yield* Schema.encodeEffect(Schema.fromJsonString(FailureSchema))(
          new UnavailableError({ reason: "最后一次真实上游故障" }),
        ).pipe(Effect.orDie)
        yield* db
          .update(errorInbox)
          .set({
            attempts: 2,
            lastError: priorError,
            state: "pending",
            availableAt: sql`now() - interval '1 second'`,
          })
          .where(eq(errorInbox.eventId, exhaustedEid))
          .pipe(Effect.orDie)

        const fakeManager = fakeEventManager((event) => Effect.succeed(storedResult(event)))

        yield* withEventConsumer(
          2,
          fakeManager,
          Effect.gen(function* () {
            const exhaustedRow = yield* waitForInboxState(
              exhaustedEid,
              (row) => row.state === "failed" && row.leaseToken === null,
            )
            assert.strictEqual(exhaustedRow.attempts, 3)
            assert.isNotNull(exhaustedRow.lastError)
            const parsed = yield* decodeJson(FailureSchema, expectDefined(exhaustedRow.lastError))
            assert.strictEqual(parsed.code, "Unavailable")
            const exhaustedOutcomes = yield* waitForOutcomes(pid, 1)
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
        const db = yield* Db
        const pid = projectId("603")
        const stolenEid = eventId(104)

        const stolenTokenReady = yield* Deferred.make<string>()
        const failSettled = yield* Deferred.make<boolean>()

        const observedQueue = IngestQueue.of({
          ...queue,
          fail: (topic, delivery, options) =>
            queue
              .fail(topic, delivery, options)
              .pipe(Effect.tap((applied) => Deferred.succeed(failSettled, applied))),
        })

        const fakeManager = fakeEventManager(() =>
          Effect.gen(function* () {
            const [row] = yield* db
              .update(errorInbox)
              .set({
                leaseToken: sql`gen_random_uuid()`,
                leaseUntil: sql`now() + interval '60 seconds'`,
              })
              .where(eq(errorInbox.eventId, stolenEid))
              .returning({ token: errorInbox.leaseToken })
              .pipe(Effect.orDie)
            const token = expectDefined(row?.token ?? undefined, "未生成新租约令牌")
            yield* Deferred.succeed(stolenTokenReady, token)
            return yield* new CorruptError({ reason: "旧租约失主误报错误" })
          }),
        )

        yield* enqueue(pid, stolenEid, 1_700_400_210, 1_700_400_211)

        yield* withEventConsumer(
          2,
          fakeManager,
          Effect.gen(function* () {
            const stolenToken = yield* Deferred.await(stolenTokenReady)
            assert.isFalse(yield* Deferred.await(failSettled))

            const afterStolen = expectSome(yield* readInboxRow(stolenEid))
            assert.strictEqual(afterStolen.state, "processing")
            assert.strictEqual(afterStolen.leaseToken, stolenToken)
            assert.isNull(afterStolen.lastError)

            const stolenOutcomes = yield* readOutcomesForProject(pid)
            assert.strictEqual(stolenOutcomes.length, 0)
          }),
        ).pipe(Effect.provideService(IngestQueue, observedQueue))
      }),
    )
  })

  describe("Pruner 保留与清理闭环及消费者优雅停机", () => {
    test.effect("pruneExpired 完整清理各类过期记录与孤儿产物，同时保留期内与仍被引用的数据", () =>
      Effect.gen(function* () {
        const manager = yield* EventManager
        const outcomes = yield* OutcomeStore
        const alerts = yield* AlertStore
        const db = yield* Db

        const pid = projectId("701")
        yield* seedProject(pid, "pruner-test")

        const nowMs = DateTime.toEpochMillis(yield* DateTime.now)
        const expiredSec = Math.floor(nowMs / 1000) - 45 * 86_400
        const freshSec = Math.floor(nowMs / 1000) - 2 * 86_400

        const expiredEid = eventId(701)
        const freshEid = eventId(702)

        const expiredSaved = yield* manager.save(
          makeProjectEvent({
            projectId: pid,
            eventId: expiredEid,
            timestamp: expiredSec,
            release: "pruner@0.1.0",
            message: "Expired pruner error",
          }),
          saveOptions(expiredSec),
        )
        const freshSaved = yield* manager.save(
          makeProjectEvent({
            projectId: pid,
            eventId: freshEid,
            timestamp: freshSec,
            release: "pruner@0.2.0",
            message: "Fresh pruner error",
          }),
          saveOptions(freshSec),
        )
        assert.strictEqual(expiredSaved.kind, "stored")
        assert.strictEqual(freshSaved.kind, "stored")
        if (expiredSaved.kind !== "stored" || freshSaved.kind !== "stored") return

        yield* db
          .update(issueActionLog)
          .set({ occurredAt: toDate(expiredSec) })
          .where(
            and(
              eq(issueActionLog.type, "event_counted"),
              sql`${issueActionLog.data}->>'eventId' = ${expiredEid}`,
            ),
          )
          .pipe(Effect.orDie)
        yield* db
          .insert(releases)
          .values({
            organizationId: ORG_ID,
            version: "orphan@0.0.1",
            createdAt: toDate(expiredSec),
          })
          .pipe(Effect.orDie)

        yield* outcomes.record(pid, expiredSec, [
          singleOutcome({
            category: "error",
            outcome: "accepted",
            reason: Option.none(),
          }),
        ])
        yield* outcomes.record(pid, freshSec, [
          singleOutcome({
            category: "error",
            outcome: "accepted",
            reason: Option.none(),
          }),
        ])

        const rule = yield* alerts.createRule({
          projectId: pid,
          name: "清理验证规则",
          environment: Option.none(),
          condition: { type: "new_issue" },
          throttleSeconds: 0,
          enabled: true,
          actions: [{ type: "webhook", url: "https://hooks.example.com/pruner" }],
        })
        yield* inTx(
          alerts.record({
            ruleId: rule.id,
            ruleName: rule.name,
            actions: rule.actions,
            projectId: pid,
            issueId: decodeIssueId(expiredSaved.issueId),
            eventId: expiredEid,
            environment: Option.none(),
            condition: rule.condition,
            observed: 1,
            firedAt: expiredSec,
          }),
        )
        yield* inTx(
          alerts.record({
            ruleId: rule.id,
            ruleName: rule.name,
            actions: rule.actions,
            projectId: pid,
            issueId: decodeIssueId(freshSaved.issueId),
            eventId: freshEid,
            environment: Option.none(),
            condition: rule.condition,
            observed: 1,
            firedAt: freshSec,
          }),
        )
        const expiredHitIds = yield* db
          .select({ id: alertHits.id })
          .from(alertHits)
          .where(eq(alertHits.eventId, expiredEid))
          .pipe(Effect.orDie)
        for (const hit of expiredHitIds) {
          yield* db
            .update(notificationOutbox)
            .set({
              createdAt: toDate(expiredSec),
              deliveredAt: toDate(expiredSec),
              state: "delivered",
            })
            .where(eq(notificationOutbox.hitId, hit.id))
            .pipe(Effect.orDie)
        }

        const orphanBlobSha = "1".repeat(40)
        const referencedBlobSha = "2".repeat(40)
        yield* db
          .insert(artifactBlobs)
          .values([
            {
              checksum: orphanBlobSha,
              size: 4,
              content: Buffer.from([1, 2, 3, 4]),
              createdAt: toDate(expiredSec),
            },
            {
              checksum: referencedBlobSha,
              size: 4,
              content: Buffer.from([5, 6, 7, 8]),
              createdAt: toDate(expiredSec),
            },
          ])
          .pipe(Effect.orDie)
        yield* db
          .insert(artifactBundles)
          .values({
            id: randomUUID(),
            organizationId: ORG_ID,
            checksum: referencedBlobSha,
            size: 4,
            artifactCount: 1,
            hasDebugIds: false,
            expiresAt: new Date(nowMs + 10 * 86_400_000),
          })
          .pipe(Effect.orDie)

        yield* enqueue(pid, eventId(703), expiredSec, expiredSec)
        yield* db
          .update(errorInbox)
          .set({ state: "failed", availableAt: toDate(expiredSec) })
          .where(eq(errorInbox.eventId, eventId(703)))
          .pipe(Effect.orDie)

        const summary = yield* pruneExpired(30, 30)
        assert.isAtLeast(summary.events, 1)
        assert.isAtLeast(summary.outcomes, 1)
        assert.isAtLeast(summary.outbox, 1)
        assert.isAtLeast(summary.alertHits, 1)
        assert.isAtLeast(summary.releases, 2)
        assert.isAtLeast(summary.inbox, 1)
        assert.isAtLeast(summary.inboxDedup, 1)

        const remaining = [
          ["过期事件", sql`SELECT 1 FROM events WHERE event_id = ${expiredEid}`, 0],
          ["未过期事件", sql`SELECT 1 FROM events WHERE event_id = ${freshEid}`, 1],
          ["过期告警命中", sql`SELECT 1 FROM alert_hits WHERE event_id = ${expiredEid}`, 0],
          ["未过期告警命中", sql`SELECT 1 FROM alert_hits WHERE event_id = ${freshEid}`, 1],
          [
            "被清理的 release",
            sql`SELECT 1 FROM releases WHERE version IN ('pruner@0.1.0', 'orphan@0.0.1')`,
            0,
          ],
          ["保留的 release", sql`SELECT 1 FROM releases WHERE version = 'pruner@0.2.0'`, 1],
          [
            "孤立 artifact blob",
            sql`SELECT 1 FROM artifact_blobs WHERE checksum = ${orphanBlobSha}`,
            0,
          ],
          [
            "被引用 artifact blob",
            sql`SELECT 1 FROM artifact_blobs WHERE checksum = ${referencedBlobSha}`,
            1,
          ],
        ] as const
        for (const [name, query, expected] of remaining) {
          assert.strictEqual(yield* countRows(query), expected, name)
        }
      }),
    )

    test.effect("Scope 关闭触发优雅停机：等待当前在途任务结算，并不再领取下一条任务", () =>
      Effect.gen(function* () {
        const database = yield* Database
        const pid = projectId("702")
        const firstEid = eventId(711)
        const secondEid = eventId(712)

        const firstStarted = yield* Deferred.make<void>()
        const releaseFirst = yield* Deferred.make<void>()

        yield* enqueue(pid, firstEid, 1_700_500_001, 1_700_500_001)
        yield* enqueue(pid, secondEid, 1_700_500_002, 1_700_500_002)

        const fakeManager = fakeEventManager((event, options) =>
          Effect.gen(function* () {
            if (event.event.event_id === firstEid) {
              yield* Deferred.succeed(firstStarted, undefined)
              yield* Deferred.await(releaseFirst)
            }
            if (Option.isSome(options.complete)) {
              yield* database.transaction(options.complete.value)
            }
            return storedResult(event)
          }),
        )

        const scope = yield* Scope.make()
        yield* Layer.buildWithScope(eventConsumerLayer(2, fakeManager), scope)
        yield* Deferred.await(firstStarted)

        const closing = yield* Effect.forkChild(Scope.close(scope, Exit.void))
        yield* Effect.sleep("50 millis")
        assert.isUndefined(closing.pollUnsafe())

        yield* Deferred.succeed(releaseFirst, undefined)
        yield* Fiber.await(closing)

        assert.isTrue(Option.isNone(yield* readInboxRow(firstEid)))
        const secondRow = expectSome(yield* readInboxRow(secondEid))
        assert.strictEqual(secondRow.state, "pending")
      }),
    )
  })
})
