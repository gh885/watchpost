import { assert, describe, it } from "@effect/vitest"
import { Db } from "@watchpost/postgres"
import { sql, type SQL } from "drizzle-orm"
import { DateTime, Effect, Fiber, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"

import {
  queryRows,
  TestDatabase,
  testPostgresLayer,
  withTestPostgresLayer,
} from "../src/postgres.ts"

const CountRowSchema = Schema.Struct({ count: Schema.String })
const DatabaseRowSchema = Schema.Struct({ name: Schema.String })
const EpochRowSchema = Schema.Struct({ epochMs: Schema.Finite })

const countRows = (table: SQL) =>
  queryRows(sql`SELECT count(*)::text AS count FROM ${table}`, CountRowSchema).pipe(
    Effect.map(([row]) => row?.count),
  )

withTestPostgresLayer("withTestPostgresLayer 默认真时钟与用例自动清表", Layer.empty, (test) => {
  test.effect("克隆已迁移模板且 Effect 时钟与 PostgreSQL NOW() 对齐", () =>
    Effect.gen(function* () {
      const db = yield* Db
      const testDb = yield* TestDatabase

      assert.isTrue(testDb.name.startsWith("watchpost_test_"))

      const [dbRow] = yield* queryRows(sql`SELECT current_database() AS name`, DatabaseRowSchema)
      assert.strictEqual(dbRow?.name, testDb.name)
      assert.isTrue(Number((yield* countRows(sql`"drizzle"."__drizzle_migrations"`)) ?? "0") > 0)

      const effectNow = yield* DateTime.now
      const [pgNowRow] = yield* queryRows(
        sql`SELECT (EXTRACT(EPOCH FROM NOW()) * 1000)::double precision AS "epochMs"`,
        EpochRowSchema,
      )
      if (pgNowRow === undefined) {
        assert.fail("未读到 PostgreSQL 当前时间")
        return
      }
      assert.isTrue(Math.abs(DateTime.toEpochMillis(effectNow) - pgNowRow.epochMs) < 5_000)

      yield* db
        .execute(
          sql`INSERT INTO "organization" ("id", "name", "slug", "created_at") VALUES ('019845e1-682f-4b02-a706-3b2422d13aec', 'Test Org', 'test-org', NOW())`,
        )
        .pipe(Effect.orDie)
    }),
  )

  test.effect("下一用例开始前自动清空业务表并保留迁移账本", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* countRows(sql`"organization"`), "0")
      assert.isTrue(Number((yield* countRows(sql`"drizzle"."__drizzle_migrations"`)) ?? "0") > 0)
    }),
  )
})

withTestPostgresLayer(
  "withTestPostgresLayer 虚拟时钟模式",
  Layer.empty,
  (test) => {
    test.effect("TestClock 推进虚拟时间同时保留真实数据库访问", () =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          Effect.sleep("5 seconds").pipe(Effect.as("woken" as const)),
        )
        yield* TestClock.adjust("5 seconds")
        assert.strictEqual(yield* Fiber.join(fiber), "woken")
        assert.strictEqual(yield* countRows(sql`"organization"`), "0")
      }),
    )
  },
  { clock: "test" },
)

const probeIsolatedDatabase = Effect.fnUntraced(function* (index: number) {
  const db = yield* Db
  const testDb = yield* TestDatabase
  const id = `019845e1-682f-4b02-a706-3b2422d13ae${String(index)}`
  yield* db
    .execute(
      sql`INSERT INTO "organization" ("id", "name", "slug", "created_at") VALUES (${id}, ${`Org ${String(index)}`}, ${`org-${String(index)}`}, NOW())`,
    )
    .pipe(Effect.orDie)
  return { name: testDb.name, count: yield* countRows(sql`"organization"`) }
})

const runIsolatedDatabase = (index: number) =>
  Effect.scoped(
    Layer.build(testPostgresLayer).pipe(
      Effect.flatMap((context) =>
        probeIsolatedDatabase(index).pipe(Effect.provideContext(context)),
      ),
    ),
  )

describe("testPostgresLayer 并发克隆隔离", () => {
  it.live("4 个并发测试库互不冲突且数据完全隔离", () =>
    Effect.gen(function* () {
      const results = yield* Effect.forEach([0, 1, 2, 3], runIsolatedDatabase, { concurrency: 4 })
      assert.strictEqual(new Set(results.map((item) => item.name)).size, 4)
      for (const item of results) assert.strictEqual(item.count, "1")
    }),
  )
})
