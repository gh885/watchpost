import { assert } from "@effect/vitest"
import { artifactStoreLayer as artifactsPostgres } from "@watchpost/artifacts/db"
import { EventIdSchema, type EventId, type ProjectEvent } from "@watchpost/events/interfaces"
import { eventStoreLayer as eventStorePostgres } from "@watchpost/eventstore/db"
import { eventNodes, events as eventTable } from "@watchpost/eventstore/db/schema"
import { EventStore } from "@watchpost/eventstore/service"
import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import type { EventPayload } from "@watchpost/inbox"
import {
  ingestQueueLayer as inboxPostgres,
  outcomeStoreLayer as outcomesPostgres,
} from "@watchpost/inbox/db"
import { IngestQueue, OutcomeStore } from "@watchpost/inbox/service"
import { IssueIdSchema } from "@watchpost/issues"
import { issueStoreLayer as issueStorePostgres } from "@watchpost/issues/db"
import { IssueStore } from "@watchpost/issues/service"
import { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { releaseStoreLayer as releaseStorePostgres } from "@watchpost/releases/db"
import { ReleaseStore } from "@watchpost/releases/service"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Duration, Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { consumer } from "../src/consumer.ts"
import { EventManager, type SaveResult } from "../src/event_manager.ts"

const cryptoLayer = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

const storageLayer = Layer.provideMerge(
  Layer.mergeAll(
    eventStorePostgres,
    issueStorePostgres(eventTable),
    releaseStorePostgres,
    inboxPostgres,
    outcomesPostgres,
    artifactsPostgres({ retentionDays: 30 }),
  ),
  cryptoLayer,
)

const eventManagerLayer = Layer.provideMerge(EventManager.layer, storageLayer)

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const ORG_ID = "019845e1-682f-4b02-a706-3b2422d13e01"

const seedProject = Effect.fnUntraced(function* (id: ProjectId, slug: string) {
  const db = yield* Db
  yield* db
    .insert(projects)
    .values({
      id,
      organizationId: ORG_ID,
      slug,
    })
    .pipe(Effect.orDie)
})

const makeProjectEvent = (options: {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly timestamp: number
  readonly release?: string
  readonly message?: string
  readonly extraRaw?: Record<string, unknown>
}): ProjectEvent => {
  const message = options.message ?? "TypeError: worker test"
  const baseEvent = {
    type: "error" as const,
    event_id: options.eventId,
    timestamp: options.timestamp,
    level: "error" as const,
    environment: "prod",
    ...(options.release !== undefined ? { release: options.release } : {}),
    message: { formatted: message },
  }
  return {
    project_id: options.projectId,
    event: baseEvent,
    raw: {
      ...baseEvent,
      ...options.extraRaw,
    },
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

const readInboxRow = Effect.fnUntraced(function* (eid: EventId) {
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`SELECT state, attempts, lease_token AS "leaseToken", last_error AS "lastError"
          FROM ingest_inbox WHERE event_id = ${eid}`,
    )
    .pipe(Effect.orDie)
  const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(InboxRowSchema))(result.rows).pipe(
    Effect.orDie,
  )
  return row
})

const readOutcomesForEvent = Effect.fnUntraced(function* (eid: EventId) {
  const db = yield* Db
  const result = yield* db
    .execute(sql`SELECT outcome, reason FROM ingest_outcomes WHERE event_id = ${eid}`)
    .pipe(Effect.orDie)
  return yield* Schema.decodeUnknownEffect(Schema.Array(OutcomeRowSchema))(result.rows).pipe(
    Effect.orDie,
  )
})

const waitForInboxState = Effect.fnUntraced(function* (
  eid: EventId,
  predicate: (row: typeof InboxRowSchema.Type) => boolean,
) {
  for (let step = 0; step < 100; step += 1) {
    const row = yield* readInboxRow(eid)
    if (row !== undefined && predicate(row)) return row
    yield* Effect.sleep(Duration.millis(25))
  }
  const latest = yield* readInboxRow(eid)
  return yield* Effect.die(
    new Error(`等待 inbox 状态超时，当前状态：${latest?.state ?? "missing"}`),
  )
})

const waitForOutcomes = Effect.fnUntraced(function* (eid: EventId, expectedLength: number) {
  for (let step = 0; step < 100; step += 1) {
    const rows = yield* readOutcomesForEvent(eid)
    if (rows.length >= expectedLength) return rows
    yield* Effect.sleep(Duration.millis(25))
  }
  const latest = yield* readOutcomesForEvent(eid)
  return yield* Effect.die(new Error(`等待 outcome 超时，当前数量：${String(latest.length)}`))
})

const decodeFailure = Schema.decodeEffect(Schema.fromJsonString(FailureSchema))

withTestPostgresLayer(
  "EventManager 接入幂等、重复回滚与并发提交不变量",
  eventManagerLayer,
  (test) => {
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
        const claimed = yield* queue.claim(60)
        if (Option.isNone(claimed)) {
          assert.fail("领取待处理事件失败")
        }

        const firstResult = yield* manager.save(firstEvent, {
          receivedAt: ts + 1,
          configRevision: 1,
          projectRoot: Option.none(),
          complete: Option.some(queue.complete(claimed.value)),
        })
        assert.strictEqual(firstResult.kind, "stored")
        if (firstResult.kind !== "stored") return

        const inboxAfterFirst = yield* readInboxRow(eid)
        assert.strictEqual(inboxAfterFirst?.state, "completed")
        assert.isNull(inboxAfterFirst?.leaseToken)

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

        const savedIssueId = yield* Schema.decodeEffect(IssueIdSchema)(firstResult.issueId).pipe(
          Effect.orDie,
        )
        const issue = yield* issues.get(pid, savedIssueId, {
          environment: Option.none(),
          release: Option.none(),
          trend: Option.none(),
          start: Option.none(),
          end: Option.none(),
        })
        assert.strictEqual(issue.count, 1, "重复事件回滚后 Issue 计数必须仍为 1")

        const releaseSummary = yield* releases.detail(pid, "1.0.0")
        assert.isTrue(Option.isSome(releaseSummary))
        if (Option.isSome(releaseSummary)) {
          assert.strictEqual(releaseSummary.value.new_groups, 1)
        }

        const actionResult = yield* db
          .execute(
            sql`SELECT type FROM issue_action_log WHERE issue_id = ${firstResult.issueId}::uuid ORDER BY id`,
          )
          .pipe(Effect.orDie)
        const ActionTypeSchema = Schema.Struct({ type: Schema.String })
        const actionRows = yield* Schema.decodeUnknownEffect(Schema.Array(ActionTypeSchema))(
          actionResult.rows,
        ).pipe(Effect.orDie)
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
        const firstClaim = yield* queue.claim(30)
        if (Option.isNone(firstClaim)) {
          assert.fail("首次领取失败")
        }

        yield* db
          .execute(
            sql`UPDATE ingest_inbox SET lease_until = now() - interval '1 second' WHERE id = ${firstClaim.value.id}::uuid`,
          )
          .pipe(Effect.orDie)

        const secondClaim = yield* queue.claim(30)
        if (Option.isNone(secondClaim)) {
          assert.fail("租约超时后二次领取失败")
        }

        const deliveries = [firstClaim.value, secondClaim.value]
        const results = yield* Effect.forEach(
          deliveries,
          (delivery) =>
            manager.save(ev, {
              receivedAt: ts + 1,
              configRevision: 1,
              projectRoot: Option.none(),
              complete: Option.some(queue.complete(delivery)),
            }),
          { concurrency: 2 },
        )

        const storedResults = results.filter(
          (item): item is Extract<SaveResult, { readonly kind: "stored" }> =>
            item.kind === "stored",
        )
        const duplicateResults = results.filter((item) => item.kind === "duplicate")
        assert.strictEqual(storedResults.length, 1)
        assert.strictEqual(duplicateResults.length, 1)

        const targetIssueId = storedResults[0]?.issueId
        if (targetIssueId === undefined) {
          assert.fail("并发提交未产生 stored 结果")
        }
        const savedIssueId = yield* Schema.decodeEffect(IssueIdSchema)(targetIssueId).pipe(
          Effect.orDie,
        )
        const issue = yield* issues.get(pid, savedIssueId, {
          environment: Option.none(),
          release: Option.none(),
          trend: Option.none(),
          start: Option.none(),
          end: Option.none(),
        })
        assert.strictEqual(issue.count, 1)

        const inboxRow = yield* readInboxRow(eid)
        assert.strictEqual(inboxRow?.state, "completed")

        const storedEvent = yield* events.get(pid, eid)
        assert.strictEqual(storedEvent.event.event_id, eid)
      }),
    )
  },
)

const consumerBaseLayer = Layer.merge(inboxPostgres, outcomesPostgres)

withTestPostgresLayer(
  "worker consumer 重试退避、终态失败、耗尽保留与租约失效放弃不变量",
  consumerBaseLayer,
  (test) => {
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
                yield* Option.getOrElse(options.complete, () => Effect.void).pipe(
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

    test.effect(
      "超过 maxAttempts 走 exhaust 保留原 last_error 并记 attempts_exhausted；租约失效时放弃且不覆盖新租约",
      () =>
        Effect.gen(function* () {
          const queue = yield* IngestQueue
          const outcomes = yield* OutcomeStore
          const db = yield* Db
          const pid = projectId("602")

          const exhaustedEid = eventId(103)
          const stolenEid = eventId(104)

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

          let stolenByOtherToken = ""
          const fakeManager = Layer.succeed(
            EventManager,
            EventManager.of({
              save: (event) =>
                Effect.gen(function* () {
                  if (event.event.event_id === stolenEid) {
                    const updated = yield* db
                      .execute(
                        sql`UPDATE ingest_inbox
                          SET lease_token = gen_random_uuid(), lease_until = now() + interval '60 seconds'
                          WHERE event_id = ${stolenEid}
                          RETURNING lease_token AS "token"`,
                      )
                      .pipe(Effect.orDie)
                    const TokenSchema = Schema.Struct({ token: Schema.String })
                    const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(TokenSchema))(
                      updated.rows,
                    ).pipe(Effect.orDie)
                    stolenByOtherToken = row?.token ?? ""
                    return yield* new CorruptError({ reason: "旧租约失主误报错误" })
                  }
                  return {
                    kind: "stored",
                    eventId: event.event.event_id,
                    issueId: "019845e1-682f-4b02-a706-3b2422d13f02",
                  }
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
              const parsed = yield* decodeFailure(exhaustedRow.lastError).pipe(Effect.orDie)
              assert.strictEqual(parsed.code, "Unavailable")
              const exhaustedOutcomes = yield* waitForOutcomes(exhaustedEid, 1)
              assert.deepStrictEqual(exhaustedOutcomes, [
                { outcome: "invalid", reason: "attempts_exhausted" },
              ])

              yield* queue.insert(
                makePayload(
                  makeProjectEvent({
                    projectId: pid,
                    eventId: stolenEid,
                    timestamp: 1_700_400_210,
                  }),
                  1_700_400_211,
                ),
              )

              yield* waitForInboxState(
                stolenEid,
                (row) => stolenByOtherToken !== "" && row.leaseToken === stolenByOtherToken,
              )
              yield* Effect.sleep(Duration.millis(80))

              const afterStolen = yield* readInboxRow(stolenEid)
              assert.strictEqual(afterStolen?.state, "processing")
              assert.strictEqual(afterStolen?.leaseToken, stolenByOtherToken)
              assert.isNull(afterStolen?.lastError, "租约失效后旧消费者绝不能写入 last_error")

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
  },
)
