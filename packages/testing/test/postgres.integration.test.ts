import { assert, describe, it } from "@effect/vitest"
import { Db } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { DateTime, Effect, Fiber, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"

import {
  countRows,
  isolatedPostgresLayer,
  queryRows,
  TestDatabase,
  withTestPostgresLayer,
} from "../src/test-database.ts"

const DatabaseRowSchema = Schema.Struct({ name: Schema.String })
const EpochRowSchema = Schema.Struct({ epochMs: Schema.Finite })

const organizationCount = countRows(sql`SELECT 1 FROM "organization"`)

const insertOrganization = (id: string, name: string, slug: string) =>
  Effect.flatMap(Db, (db) =>
    db
      .execute(
        sql`INSERT INTO "organization" ("id", "name", "slug", "created_at") VALUES (${id}, ${name}, ${slug}, NOW())`,
      )
      .pipe(Effect.orDie),
  )

withTestPostgresLayer("withTestPostgresLayer 默认真时钟与清表隔离", Layer.empty, (test) => {
  test.effect("克隆已迁移模板、时钟对齐且 truncate 清空业务表并保留迁移账本", () =>
    Effect.gen(function* () {
      const testDb = yield* TestDatabase

      assert.isTrue(testDb.name.startsWith("watchpost_test_"))

      const [dbRow] = yield* queryRows(sql`SELECT current_database() AS name`, DatabaseRowSchema)
      assert.strictEqual(dbRow?.name, testDb.name)
      const migrationsBefore = yield* countRows(sql`SELECT 1 FROM "drizzle"."__drizzle_migrations"`)
      assert.isAbove(migrationsBefore, 0)

      const effectNow = yield* DateTime.now
      const [pgNowRow] = yield* queryRows(
        sql`SELECT (EXTRACT(EPOCH FROM NOW()) * 1000)::double precision AS "epochMs"`,
        EpochRowSchema,
      )
      assert.isDefined(pgNowRow, "未读到 PostgreSQL 当前时间")
      assert.isBelow(Math.abs(DateTime.toEpochMillis(effectNow) - pgNowRow.epochMs), 5_000)

      yield* insertOrganization("019845e1-682f-4b02-a706-3b2422d13aec", "Test Org", "test-org")
      assert.strictEqual(yield* organizationCount, 1)

      yield* testDb.truncate
      assert.strictEqual(yield* organizationCount, 0)
      assert.strictEqual(
        yield* countRows(sql`SELECT 1 FROM "drizzle"."__drizzle_migrations"`),
        migrationsBefore,
      )
    }),
  )
})

withTestPostgresLayer(
  "withTestPostgresLayer 虚拟时钟模式",
  Layer.empty,
  (test) => {
    test.effect("TestClock 推进虚拟时间同时保留真实数据库访问", () =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(Effect.sleep("5 seconds").pipe(Effect.as("woken")))
        yield* TestClock.adjust("5 seconds")
        assert.strictEqual(yield* Fiber.join(fiber), "woken")
        assert.strictEqual(yield* organizationCount, 0)
      }),
    )
  },
  { clock: "test" },
)

const probeIsolatedDatabase = Effect.fnUntraced(function* (index: number) {
  const testDb = yield* TestDatabase
  const id = `019845e1-682f-4b02-a706-${index.toString(16).padStart(12, "0")}`
  yield* insertOrganization(id, `Org ${String(index)}`, `org-${String(index)}`)
  return { name: testDb.name, count: yield* organizationCount }
})

const runIsolatedDatabase = (index: number) =>
  Effect.scoped(
    Layer.build(isolatedPostgresLayer).pipe(
      Effect.flatMap((context) =>
        probeIsolatedDatabase(index).pipe(Effect.provideContext(context)),
      ),
    ),
  )

describe("isolatedPostgresLayer 并发克隆隔离", () => {
  it.live("3 个并发测试库互不冲突且数据完全隔离", () =>
    Effect.gen(function* () {
      const results = yield* Effect.forEach([0, 1, 2], runIsolatedDatabase, { concurrency: 3 })
      assert.strictEqual(new Set(results.map((item) => item.name)).size, 3)
      for (const item of results) assert.strictEqual(item.count, 1)
    }),
  )
})
