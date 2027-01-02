import { createHash, randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { NodeFileSystem } from "@effect/platform-node"
import { layer as vitestLayer, type Vitest } from "@effect/vitest"
import { Database, Db, live, migrate, type Queryable } from "@watchpost/postgres"
import { configProvider } from "@watchpost/runtime/provider"
import { sql, type SQL } from "drizzle-orm"
import { Config, Context, Effect, Exit, Layer, Option, Redacted, References, Schema } from "effect"
import type { SqlClient } from "effect/sql"

const TEMPLATE_DATABASE = "watchpost_test_template"
const DATABASE_PREFIX = "watchpost_test_"
const TEMPLATE_LOCK_KEY = 742081923
const CLONE_MAX_ATTEMPTS = 5
const CLONE_RETRY_DELAY_MS = 50
const TEST_MAX_CONNECTIONS = 8
const SAFE_IDENTIFIER = /^[a-z0-9_]+$/u
const SAFE_COMMENT = /^[a-z0-9:-]+$/u
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])
const WORKSPACE_ROOT = resolve(import.meta.dirname, "../../..")
const MIGRATIONS_FOLDER = join(WORKSPACE_ROOT, "drizzle")
const WORKER_DATABASES = new Set<string>()

const envConfig = Config.all({
  testDatabaseUrl: Config.option(Config.String("TEST_DATABASE_URL")),
  databaseUrl: Config.option(Config.Redacted("DATABASE_URL")),
  ci: Config.Boolean("CI").pipe(Config.withDefault(false)),
  rebuildTemplate: Config.Boolean("WATCHPOST_TEST_REBUILD_TEMPLATE").pipe(
    Config.withDefault(false),
  ),
  vitestWorkerId: Config.option(Config.String("VITEST_WORKER_ID")),
})

const assertTestId = (name: string): string => {
  if (!name.startsWith(DATABASE_PREFIX) || !SAFE_IDENTIFIER.test(name)) {
    throw new Error(`非法测试数据库名：${name}`)
  }
  return name
}

const computeMigrationsDigest = (): string => {
  const hash = createHash("sha256")
  const dirs = readdirSync(MIGRATIONS_FOLDER, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .toSorted()
  for (const dir of dirs) {
    const file = join(MIGRATIONS_FOLDER, dir, "migration.sql")
    if (existsSync(file)) hash.update(dir).update("\0").update(readFileSync(file)).update("\0")
  }
  return `watchpost-migrations:${hash.digest("hex").slice(0, 32)}`
}

const readTestTarget = Effect.fnUntraced(function* () {
  const provider = yield* configProvider()
  const cfg = yield* envConfig.parse(provider)
  const explicit = Option.filter(cfg.testDatabaseUrl, (v) => v.trim() !== "")
  const configured = Option.filter(cfg.databaseUrl, (v) => Redacted.value(v).trim() !== "")
  if (Option.isNone(explicit) && Option.isNone(configured)) {
    throw new Error(
      "DATABASE_URL 未设置：请在根目录 .env 中配置，或通过 DATABASE_URL_FILE 指向密钥文件",
    )
  }
  const parsed = new URL(
    Option.isSome(explicit) ? explicit.value : Redacted.value(Option.getOrThrow(configured)),
  )
  if (!cfg.ci && Option.isNone(explicit) && !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`测试数据库仅允许本机实例，收到主机：${parsed.hostname}`)
  }
  return {
    base: parsed,
    rebuildTemplate: cfg.rebuildTemplate,
    vitestWorkerId: cfg.vitestWorkerId,
  }
}, Effect.orDie)

const databaseUrlFor = (base: URL, name: string): Redacted.Redacted => {
  const next = new URL(base.toString())
  next.pathname = `/${name}`
  return Redacted.make(next.toString())
}

export const execSql = (query: SQL) =>
  Effect.flatMap(Db, (db) => db.execute(query).pipe(Effect.orDie))

const runOnAdmin = <A>(
  base: URL,
  effect: Effect.Effect<A, never, Db | Database>,
): Effect.Effect<A> =>
  Effect.scoped(
    Layer.build(live({ url: databaseUrlFor(base, "postgres"), maxConnections: 1 })).pipe(
      Effect.catchDefect((defect) =>
        Effect.die(
          new Error(
            `无法连接测试 PostgreSQL（${base.hostname}:${base.port || "5432"}），请先启动本地数据库（wsl.exe -- docker compose up -d --wait）`,
            { cause: defect },
          ),
        ),
      ),
      Effect.flatMap((ctx) => Effect.provideContext(effect, ctx)),
    ),
  )

const realDelay = (ms: number): Effect.Effect<void> =>
  Effect.promise(
    () =>
      new Promise<void>((done) => {
        setTimeout(done, ms)
      }),
  )

const dropDatabase = (name: string) =>
  execSql(sql`DROP DATABASE IF EXISTS ${sql.identifier(assertTestId(name))} WITH (FORCE)`)

const terminateConnections = (name: string) =>
  execSql(
    sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${assertTestId(name)} AND pid <> pg_backend_pid()`,
  )

export const inTx = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Database, (database) => database.transaction(effect))

export function queryRows<S extends Schema.Top>(
  query: SQL,
  schema: S,
  db: Queryable,
): Effect.Effect<readonly S["Type"][], never, S["DecodingServices"]>
export function queryRows<S extends Schema.Top>(
  query: SQL,
  schema: S,
): Effect.Effect<readonly S["Type"][], never, Db | S["DecodingServices"]>
export function queryRows<S extends Schema.Top>(
  query: SQL,
  schema: S,
  db?: Queryable,
): Effect.Effect<readonly S["Type"][], never, Db | S["DecodingServices"]> {
  return Effect.gen(function* () {
    const client = db ?? (yield* Db)
    const rows: unknown = (yield* client.execute(query).pipe(Effect.orDie)).rows
    return yield* Schema.decodeUnknownEffect(Schema.Array(schema))(rows).pipe(Effect.orDie)
  })
}

const CountRowSchema = Schema.Struct({ count: Schema.Int })

export const countRows = (query: SQL): Effect.Effect<number, never, Db> =>
  Effect.map(
    queryRows(sql`SELECT count(*)::int AS "count" FROM (${query}) AS "counted"`, CountRowSchema),
    (rows) => Option.getOrThrow(Option.fromUndefinedOr(rows[0]?.count)),
  )

const EpochRowSchema = Schema.Struct({ epochSeconds: Schema.Finite })

export const postgresNowSeconds: Effect.Effect<number, never, Db> = Effect.map(
  queryRows(
    sql`SELECT EXTRACT(EPOCH FROM clock_timestamp())::double precision AS "epochSeconds"`,
    EpochRowSchema,
  ),
  (rows) => Option.getOrThrow(Option.fromUndefinedOr(rows[0]?.epochSeconds)),
)

const cleanupLingeringOnAdmin = Effect.fnUntraced(function* () {
  const rows = yield* queryRows(
    sql`SELECT datname FROM pg_database WHERE starts_with(datname, ${DATABASE_PREFIX}) AND datname <> ${TEMPLATE_DATABASE}`,
    Schema.Struct({ datname: Schema.String }),
  )
  for (const { datname } of rows) yield* dropDatabase(datname)
})

const cloneFromTemplateOnAdmin = Effect.fnUntraced(function* (name: string) {
  const safe = assertTestId(name)
  const db = yield* Db
  yield* execSql(sql`SELECT pg_advisory_lock(${TEMPLATE_LOCK_KEY})`)
  yield* Effect.gen(function* () {
    for (let attempt = 1; ; attempt += 1) {
      const exit = yield* Effect.exit(
        db.execute(
          sql`CREATE DATABASE ${sql.identifier(safe)} TEMPLATE ${sql.identifier(TEMPLATE_DATABASE)}`,
        ),
      )
      if (Exit.isSuccess(exit)) return undefined
      if (attempt >= CLONE_MAX_ATTEMPTS)
        return yield* Effect.failCause(exit.cause).pipe(Effect.orDie)
      yield* terminateConnections(TEMPLATE_DATABASE)
      yield* realDelay(CLONE_RETRY_DELAY_MS)
    }
  }).pipe(
    Effect.ensuring(
      db.execute(sql`SELECT pg_advisory_unlock(${TEMPLATE_LOCK_KEY})`).pipe(Effect.ignore),
    ),
  )
})

export const prepareTemplateDatabase = Effect.fn("testing.prepareTemplateDatabase")(function* () {
  const { base, rebuildTemplate } = yield* readTestTarget()
  const digest = computeMigrationsDigest()
  const needsMigration = yield* runOnAdmin(
    base,
    Effect.gen(function* () {
      yield* cleanupLingeringOnAdmin()
      if (!rebuildTemplate) {
        const [row] = yield* queryRows(
          sql`SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = ${TEMPLATE_DATABASE}`,
          Schema.Struct({ comment: Schema.NullOr(Schema.String) }),
        )
        if (row?.comment === digest) return false
      }
      yield* dropDatabase(TEMPLATE_DATABASE)
      yield* execSql(sql`CREATE DATABASE ${sql.identifier(TEMPLATE_DATABASE)}`)
      return true
    }),
  )
  if (!needsMigration) return
  yield* migrate({
    url: databaseUrlFor(base, TEMPLATE_DATABASE),
    migrationsFolder: MIGRATIONS_FOLDER,
  })
  if (!SAFE_COMMENT.test(digest)) throw new Error(`非法模板库注释：${digest}`)
  if (!SAFE_IDENTIFIER.test(TEMPLATE_DATABASE)) throw new Error(`非法标识符：${TEMPLATE_DATABASE}`)
  yield* runOnAdmin(
    base,
    terminateConnections(TEMPLATE_DATABASE).pipe(
      Effect.andThen(execSql(sql.raw(`COMMENT ON DATABASE "${TEMPLATE_DATABASE}" IS '${digest}'`))),
    ),
  )
})

export const cleanupTestDatabases = Effect.fn("testing.cleanupTestDatabases")(function* () {
  const { base } = yield* readTestTarget()
  yield* runOnAdmin(base, cleanupLingeringOnAdmin())
})

const ensureWorkerDatabaseOnAdmin = Effect.fnUntraced(function* (name: string) {
  const safe = assertTestId(name)
  const rows = yield* queryRows(
    sql`SELECT 1 AS found FROM pg_database WHERE datname = ${safe}`,
    Schema.Struct({ found: Schema.Int }),
  )
  if (rows.length > 0) return true
  yield* cloneFromTemplateOnAdmin(safe)
  return false
})

const buildTruncateQuery = Effect.fn("testing.buildTruncateQuery")(function* () {
  const rows = yield* queryRows(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__drizzle_migrations' ORDER BY tablename`,
    Schema.Struct({ tablename: Schema.String }),
  )
  if (rows.length === 0) return Option.none<SQL>()
  for (const { tablename } of rows) {
    if (!SAFE_IDENTIFIER.test(tablename)) throw new Error(`非法表名：${tablename}`)
  }
  const checks = rows
    .map(
      ({ tablename }) =>
        `IF EXISTS (SELECT 1 FROM "${tablename}" LIMIT 1) THEN dirty := array_append(dirty, '"${tablename}"'); END IF;`,
    )
    .join(" ")
  return Option.some(
    sql.raw(
      `DO $$ DECLARE dirty text[] := ARRAY[]::text[]; BEGIN ${checks} IF array_length(dirty, 1) IS NOT NULL THEN EXECUTE 'TRUNCATE TABLE ' || array_to_string(dirty, ', ') || ' RESTART IDENTITY CASCADE'; END IF; END $$;`,
    ),
  )
})

export class TestDatabase extends Context.Service<
  TestDatabase,
  { readonly name: string; readonly url: Redacted.Redacted; readonly truncate: Effect.Effect<void> }
>()("watchpost/testing/TestDatabase") {}

export type TestPostgresServices = Db | Database | TestDatabase | SqlClient.SqlClient

const makeTestDatabaseLayer = (name: string, url: Redacted.Redacted, truncateOnInit: boolean) =>
  Layer.provideMerge(
    Layer.effect(
      TestDatabase,
      Effect.gen(function* () {
        const db = yield* Db
        const truncateQuery = yield* buildTruncateQuery()
        const truncate = Option.match(truncateQuery, {
          onNone: () => Effect.void,
          onSome: (query) => db.execute(query).pipe(Effect.asVoid, Effect.orDie),
        })
        if (truncateOnInit) yield* truncate
        return TestDatabase.of({ name, url, truncate })
      }),
    ),
    live({ url, maxConnections: TEST_MAX_CONNECTIONS }),
  )

const acquireIsolatedDatabase = Effect.fnUntraced(function* (base: URL) {
  const name = `${DATABASE_PREFIX}${randomBytes(6).toString("hex")}`
  yield* Effect.acquireRelease(
    runOnAdmin(base, cloneFromTemplateOnAdmin(name)).pipe(Effect.as(name)),
    (created) => runOnAdmin(base, dropDatabase(created)).pipe(Effect.ignore),
  )
  return makeTestDatabaseLayer(name, databaseUrlFor(base, name), false)
})

export const isolatedPostgresLayer: Layer.Layer<TestPostgresServices> = Layer.unwrap(
  Effect.gen(function* () {
    const { base } = yield* readTestTarget()
    return yield* acquireIsolatedDatabase(base)
  }),
).pipe(Layer.provide(NodeFileSystem.layer))

export const testPostgresLayer: Layer.Layer<TestPostgresServices> = Layer.unwrap(
  Effect.gen(function* () {
    const { base, vitestWorkerId } = yield* readTestTarget()
    const workerId = Option.filter(
      Option.map(vitestWorkerId, (id) => id.trim().toLowerCase()),
      (id) => id !== "" && SAFE_IDENTIFIER.test(id),
    )
    if (Option.isNone(workerId)) return yield* acquireIsolatedDatabase(base)
    const name = `${DATABASE_PREFIX}w${workerId.value}`
    const reused = WORKER_DATABASES.has(name)
      ? true
      : yield* runOnAdmin(base, ensureWorkerDatabaseOnAdmin(name))
    WORKER_DATABASES.add(name)
    return makeTestDatabaseLayer(name, databaseUrlFor(base, name), reused)
  }),
).pipe(Layer.provide(NodeFileSystem.layer))

export const cleanDatabaseLayer: Layer.Layer<never, never, TestDatabase> = Layer.effectDiscard(
  Effect.flatMap(TestDatabase, (db) => db.truncate),
)

export const silentLoggingLayer = Layer.succeed(References.MinimumLogLevel, "Error")

export interface TestPostgresOptions {
  readonly clock?: "live" | "test"
  readonly truncateEach?: boolean
}

export const withTestPostgresLayer = <R, E>(
  name: string,
  extend: Layer.Layer<R, E, TestPostgresServices>,
  body: (it: Vitest.MethodsNonLive<TestPostgresServices | R>) => void,
  options?: TestPostgresOptions,
): void => {
  const combined = Layer.provideMerge(extend, Layer.merge(silentLoggingLayer, testPostgresLayer))
  const excludeTestServices = (options?.clock ?? "live") === "live"
  vitestLayer(combined, { excludeTestServices })(name, (outerIt) => {
    if (options?.truncateEach ?? true)
      outerIt.layer(cleanDatabaseLayer, { buildPerTest: true })(body)
    else body(outerIt)
  })
}
