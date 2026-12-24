import { assert } from "@effect/vitest"
import { UnavailableError } from "@watchpost/failure"
import { outcomeStoreLayer } from "@watchpost/inbox/db"
import { OutcomeStore, type OutcomeBucketDelta } from "@watchpost/inbox/service"
import { type Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { makeDecoder, waitUntil } from "@watchpost/testing/effect"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { Context, Effect, Layer, Option, Ref } from "effect"

import { bufferedOutcomeStoreLayer } from "../src/outcome-buffer.ts"

const decodeProjectId = makeDecoder(ProjectIdSchema)
const project = (raw: string): ProjectId => decodeProjectId(raw)

const FLUSH_THRESHOLD_BUCKETS = 200
const MINUTE_SECONDS = 60
const HOUR_SECONDS = 3600
const FLUSH_MS = 20

const readBaseStore = <A, E>(
  use: (store: OutcomeStore["Service"]) => Effect.Effect<A, E, Db>,
): Effect.Effect<A, E, Db> =>
  Effect.scoped(
    Effect.flatMap(Layer.build(outcomeStoreLayer), (ctx) =>
      Effect.gen(function* () {
        const store = yield* OutcomeStore
        return yield* use(store)
      }).pipe(Effect.provide(ctx)),
    ),
  )

const bufferedLayer = (flushMilliseconds: number) =>
  bufferedOutcomeStoreLayer(flushMilliseconds).pipe(Layer.provide(outcomeStoreLayer))

withTestPostgresLayer("Relay 用量缓冲存储不变量", Layer.empty, (test) => {
  test.effect(
    "未落盘增量即时并入 acceptedCount，按项目/类别/时间窗过滤，停机刷盘后基础存储一致",
    () =>
      Effect.gen(function* () {
        const p1 = project("301")
        const p2 = project("302")
        const base = 1_700_200_800
        const delta: OutcomeBucketDelta = {
          projectId: p1,
          bucket: base + 37,
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: 3,
        }

        yield* Effect.scoped(
          Effect.gen(function* () {
            const ctx = yield* Layer.build(bufferedLayer(60_000))
            yield* Effect.gen(function* () {
              const store = yield* OutcomeStore
              yield* store.record(p1, base, [
                { category: "error", outcome: "accepted", reason: Option.none(), quantity: 2 },
                {
                  category: "transaction",
                  outcome: "accepted",
                  reason: Option.none(),
                  quantity: 1,
                },
                {
                  category: "error",
                  outcome: "filtered",
                  reason: Option.some("noise"),
                  quantity: 5,
                },
              ])
              yield* store.recordDeltas([delta])
              yield* store.record(p1, base + MINUTE_SECONDS, [
                { category: "error", outcome: "accepted", reason: Option.none(), quantity: 4 },
              ])
              yield* store.record(p2, base, [
                { category: "error", outcome: "accepted", reason: Option.none(), quantity: 7 },
              ])

              assert.strictEqual(
                yield* store.acceptedCount(p1, base, base + HOUR_SECONDS, Option.none()),
                10,
              )
              assert.strictEqual(
                yield* store.acceptedCount(p1, base, base + HOUR_SECONDS, Option.some("error")),
                9,
              )
              assert.strictEqual(
                yield* store.acceptedCount(
                  p1,
                  base,
                  base + HOUR_SECONDS,
                  Option.some("transaction"),
                ),
                1,
              )
              assert.strictEqual(
                yield* store.acceptedCount(p1, base, base + MINUTE_SECONDS, Option.none()),
                6,
              )
              assert.strictEqual(
                yield* store.acceptedCount(p2, base, base + HOUR_SECONDS, Option.none()),
                7,
              )
              assert.strictEqual(
                yield* readBaseStore((baseStore) =>
                  baseStore.acceptedCount(p1, base, base + HOUR_SECONDS, Option.none()),
                ),
                0,
                "刷盘前基础存储不应可见内存增量",
              )
            }).pipe(Effect.provide(ctx))
          }),
        )

        assert.strictEqual(
          yield* readBaseStore((store) =>
            store.acceptedCount(p1, base, base + HOUR_SECONDS, Option.none()),
          ),
          10,
        )
        assert.strictEqual(
          yield* readBaseStore((store) =>
            store.acceptedCount(p2, base, base + HOUR_SECONDS, Option.none()),
          ),
          7,
        )
      }),
  )

  test.effect("累计 200 个桶触发后台刷盘，阈值前后 acceptedCount 与落库结果一致", () =>
    Effect.gen(function* () {
      const p = project("303")
      const base = 1_700_203_200
      const end = base + FLUSH_THRESHOLD_BUCKETS * MINUTE_SECONDS

      yield* Effect.scoped(
        Effect.gen(function* () {
          const ctx = yield* Layer.build(bufferedLayer(60_000))
          yield* Effect.gen(function* () {
            const store = yield* OutcomeStore
            for (let index = 0; index < FLUSH_THRESHOLD_BUCKETS - 1; index += 1) {
              yield* store.record(p, base + index * MINUTE_SECONDS, [
                { category: "error", outcome: "accepted", reason: Option.none(), quantity: 1 },
              ])
            }
            assert.strictEqual(
              yield* store.acceptedCount(p, base, end, Option.none()),
              FLUSH_THRESHOLD_BUCKETS - 1,
            )
            assert.strictEqual(
              yield* readBaseStore((baseStore) =>
                baseStore.acceptedCount(p, base, end, Option.none()),
              ),
              0,
            )

            yield* store.record(p, base + (FLUSH_THRESHOLD_BUCKETS - 1) * MINUTE_SECONDS, [
              { category: "error", outcome: "accepted", reason: Option.none(), quantity: 1 },
            ])
            assert.strictEqual(
              yield* store.acceptedCount(p, base, end, Option.none()),
              FLUSH_THRESHOLD_BUCKETS,
            )
            yield* waitUntil(
              "达到阈值后后台刷盘落库",
              Effect.map(
                readBaseStore((baseStore) => baseStore.acceptedCount(p, base, end, Option.none())),
                (count) =>
                  count === FLUSH_THRESHOLD_BUCKETS ? Option.some(undefined) : Option.none(),
              ),
              { intervalMs: 10 },
            )
          }).pipe(Effect.provide(ctx))
        }),
      )
    }),
  )

  test.effect("批量刷盘失败时回填内存缓冲，下一次刷盘补齐且 acceptedCount 不回退", () =>
    Effect.gen(function* () {
      const p = project("304")
      const base = 1_700_203_800
      const failures = yield* Ref.make(0)
      const realCtx = yield* Effect.scoped(Layer.build(outcomeStoreLayer))
      const realStore = Context.get(realCtx, OutcomeStore)
      const failingStore = Layer.succeed(
        OutcomeStore,
        OutcomeStore.of({
          ...realStore,
          recordDeltas: (deltas) =>
            Effect.gen(function* () {
              const seen = yield* Ref.getAndUpdate(failures, (value) => value + 1)
              if (seen === 0) {
                return yield* new UnavailableError({ reason: "模拟批量刷盘失败" })
              }
              return yield* realStore.recordDeltas(deltas)
            }),
        }),
      )

      yield* Effect.scoped(
        Effect.gen(function* () {
          const ctx = yield* Layer.build(
            bufferedOutcomeStoreLayer(FLUSH_MS).pipe(Layer.provide(failingStore)),
          )
          yield* Effect.gen(function* () {
            const store = yield* OutcomeStore
            yield* store.record(p, base, [
              { category: "error", outcome: "accepted", reason: Option.none(), quantity: 2 },
            ])
            yield* waitUntil(
              "首轮刷盘失败已发生",
              Effect.map(Ref.get(failures), (attempts) =>
                attempts >= 1 ? Option.some(undefined) : Option.none(),
              ),
              { intervalMs: 5 },
            )
            assert.strictEqual(
              yield* store.acceptedCount(p, base, base + HOUR_SECONDS, Option.none()),
              2,
            )
            yield* waitUntil(
              "回填后下一轮刷盘补齐",
              Effect.map(
                readBaseStore((baseStore) =>
                  baseStore.acceptedCount(p, base, base + HOUR_SECONDS, Option.none()),
                ),
                (count) => (count === 2 ? Option.some(undefined) : Option.none()),
              ),
              { intervalMs: 10 },
            )
          }).pipe(Effect.provide(ctx))
        }),
      )
    }),
  )
})
