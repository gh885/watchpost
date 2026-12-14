import { assert, describe, it } from "@effect/vitest"
import { Db } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { DateTime, Effect, Fiber, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"

import { TestDatabase, testPostgresLayer, withTestPostgres } from "../src/postgres.ts"

const CountRowSchema = Schema.Struct({
  count: Schema.String,
})

const DatabaseRowSchema = Schema.Struct({
  name: Schema.String,
})

const EpochRowSchema = Schema.Struct({
  epochMs: Schema.Finite,
})

withTestPostgres("withTestPostgres 默认真时钟与用例自动清表", (test) => {
  test.effect("克隆已迁移模板且 Effect 时钟与 PostgreSQL NOW() 对齐", () =>
    Effect.gen(function* () {
      const db = yield* Db
      const testDb = yield* TestDatabase

      assert.isTrue(testDb.name.startsWith("watchpost_test_"))

      const currentDb = yield* db.execute(sql`SELECT current_database() AS name`).pipe(Effect.orDie)
      const [dbRow] = yield* Schema.decodeUnknownEffect(Schema.Array(DatabaseRowSchema))(
        currentDb.rows,
      ).pipe(Effect.orDie)
      assert.strictEqual(dbRow?.name, testDb.name)

      const migrations = yield* db
        .execute(sql`SELECT count(*)::text AS count FROM "drizzle"."__drizzle_migrations"`)
        .pipe(Effect.orDie)
      const [migrationRow] = yield* Schema.decodeUnknownEffect(Schema.Array(CountRowSchema))(
        migrations.rows,
      ).pipe(Effect.orDie)
      assert.isTrue(Number(migrationRow?.count ?? "0") > 0)

      const effectNow = yield* DateTime.now
      const pgNowResult = yield* db
        .execute(sql`SELECT (EXTRACT(EPOCH FROM NOW()) * 1000)::double precision AS "epochMs"`)
        .pipe(Effect.orDie)
      const [pgNowRow] = yield* Schema.decodeUnknownEffect(Schema.Array(EpochRowSchema))(
        pgNowResult.rows,
      ).pipe(Effect.orDie)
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
      const db = yield* Db

      const orgCount = yield* db
        .execute(sql`SELECT count(*)::text AS count FROM "organization"`)
        .pipe(Effect.orDie)
      const [orgRow] = yield* Schema.decodeUnknownEffect(Schema.Array(CountRowSchema))(
        orgCount.rows,
      ).pipe(Effect.orDie)
      assert.strictEqual(orgRow?.count, "0")

      const migrations = yield* db
        .execute(sql`SELECT count(*)::text AS count FROM "drizzle"."__drizzle_migrations"`)
        .pipe(Effect.orDie)
      const [migrationRow] = yield* Schema.decodeUnknownEffect(Schema.Array(CountRowSchema))(
        migrations.rows,
      ).pipe(Effect.orDie)
      assert.isTrue(Number(migrationRow?.count ?? "0") > 0)
    }),
  )
})

withTestPostgres(
  "withTestPostgres 虚拟时钟模式",
  (test) => {
    test.effect("TestClock 推进虚拟时间同时保留真实数据库访问", () =>
      Effect.gen(function* () {
        const db = yield* Db
        const fiber = yield* Effect.forkChild(
          Effect.sleep("5 seconds").pipe(Effect.as("woken" as const)),
        )
        yield* TestClock.adjust("5 seconds")
        const status = yield* Fiber.join(fiber)
        assert.strictEqual(status, "woken")

        const result = yield* db
          .execute(sql`SELECT count(*)::text AS count FROM "organization"`)
          .pipe(Effect.orDie)
        const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(CountRowSchema))(
          result.rows,
        ).pipe(Effect.orDie)
        assert.strictEqual(row?.count, "0")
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
  const countResult = yield* db
    .execute(sql`SELECT count(*)::text AS count FROM "organization"`)
    .pipe(Effect.orDie)
  const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(CountRowSchema))(
    countResult.rows,
  ).pipe(Effect.orDie)
  return { name: testDb.name, count: row?.count }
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
      const names = new Set(results.map((item) => item.name))

      assert.strictEqual(names.size, 4)
      for (const item of results) {
        assert.strictEqual(item.count, "1")
      }
    }),
  )
})
