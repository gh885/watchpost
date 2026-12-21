import { createHash, randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { NodeFileSystem } from "@effect/platform-node"
import { layer as vitestLayer, type Vitest } from "@effect/vitest"
import { Database, Db, live, migrate, type Queryable } from "@watchpost/postgres"
import { configProvider } from "@watchpost/runtime/provider"
import { sql, type SQL } from "drizzle-orm"
import { Config, Context, Effect, Exit, Layer, Option, Redacted, Schema } from "effect"
import type { SqlClient } from "effect/sql"

const TEMPLATE_DATABASE = "watchpost_test_template"
const DATABASE_PREFIX = "watchpost_test_"
const TEMPLATE_LOCK_KEY = 742081923
const CLONE_MAX_ATTEMPTS = 5
const CLONE_RETRY_DELAY_MS = 50
const SAFE_IDENTIFIER = /^[a-z0-9_]+$/u
const SAFE_COMMENT = /^[a-z0-9:-]+$/u
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])
const WORKSPACE_ROOT = resolve(import.meta.dirname, "../../..")
const MIGRATIONS_FOLDER = join(WORKSPACE_ROOT, "drizzle")

const envConfig = Config.all({
  testDatabaseUrl: Config.option(Config.String("TEST_DATABASE_URL")),
  databaseUrl: Config.option(Config.Redacted("DATABASE_URL")),
  ci: Config.Boolean("CI").pipe(Config.withDefault(false)),
  rebuildTemplate: Config.Boolean("WATCHPOST_TEST_REBUILD_TEMPLATE").pipe(
    Config.withDefault(false),
  ),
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
  return { base: parsed, rebuildTemplate: cfg.rebuildTemplate }
}, Effect.orDie)

const databaseUrlFor = (base: URL, name: string): Redacted.Redacted => {
  const next = new URL(base.toString())
  next.pathname = `/${name}`
  return Redacted.make(next.toString())
}

const execSql = (query: SQL) => Effect.flatMap(Db, (db) => db.execute(query).pipe(Effect.orDie))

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

const truncatePublicTables = Effect.fn("testing.truncatePublicTables")(function* () {
  const rows = yield* queryRows(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__drizzle_migrations' ORDER BY tablename`,
    Schema.Struct({ tablename: Schema.String }),
  )
  if (rows.length === 0) return
  const tables = sql.join(
    rows.map((r) => sql.identifier(r.tablename)),
    sql.raw(", "),
  )
  yield* execSql(sql`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`)
})

export class TestDatabase extends Context.Service<
  TestDatabase,
  { readonly name: string; readonly url: Redacted.Redacted; readonly truncate: Effect.Effect<void> }
>()("watchpost/testing/TestDatabase") {}

export type TestPostgresServices = Db | Database | TestDatabase | SqlClient.SqlClient

export const testPostgresLayer: Layer.Layer<TestPostgresServices> = Layer.unwrap(
  Effect.gen(function* () {
    const { base } = yield* readTestTarget()
    const name = `${DATABASE_PREFIX}${randomBytes(6).toString("hex")}`
    yield* Effect.acquireRelease(
      runOnAdmin(base, cloneFromTemplateOnAdmin(name)).pipe(Effect.as(name)),
      (created) => runOnAdmin(base, dropDatabase(created)).pipe(Effect.ignore),
    )
    const url = databaseUrlFor(base, name)
    const serviceLayer = Layer.effect(
      TestDatabase,
      Effect.map(Db, (db) =>
        TestDatabase.of({
          name,
          url,
          truncate: truncatePublicTables().pipe(Effect.provideService(Db, db)),
        }),
      ),
    )
    return Layer.provideMerge(serviceLayer, live({ url }))
  }),
).pipe(Layer.provide(NodeFileSystem.layer))

export const cleanDatabaseLayer: Layer.Layer<never, never, TestDatabase> = Layer.effectDiscard(
  Effect.flatMap(TestDatabase, (db) => db.truncate),
)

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
  const combined = Layer.provideMerge(extend, testPostgresLayer)
  const excludeTestServices = (options?.clock ?? "live") === "live"
  vitestLayer(combined, { excludeTestServices })(name, (outerIt) => {
    if (options?.truncateEach ?? true)
      outerIt.layer(cleanDatabaseLayer, { buildPerTest: true })(body)
    else body(outerIt)
  })
}
