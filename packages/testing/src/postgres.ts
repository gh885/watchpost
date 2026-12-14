import { createHash, randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { layer as vitestLayer, type Vitest } from "@effect/vitest"
import { loadEnvFile, secretValue } from "@watchpost/config/tooling"
import { type Database, Db, live, migrate } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import {
  Config,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  Schema,
} from "effect"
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

const DatabaseNameRowSchema = Schema.Struct({
  datname: Schema.String,
})

const TemplateCommentRowSchema = Schema.Struct({
  comment: Schema.NullOr(Schema.String),
})

const TableNameRowSchema = Schema.Struct({
  tablename: Schema.String,
})

const envConfig = Config.all({
  testDatabaseUrl: Config.option(Config.String("TEST_DATABASE_URL")),
  ci: Config.Boolean("CI").pipe(Config.withDefault(false)),
  rebuildTemplate: Config.Boolean("WATCHPOST_TEST_REBUILD_TEMPLATE").pipe(
    Config.withDefault(false),
  ),
})

const assertTestIdentifier = (name: string): string => {
  if (!name.startsWith(DATABASE_PREFIX) || !SAFE_IDENTIFIER.test(name)) {
    throw new Error(`非法测试数据库名：${name}`)
  }
  return name
}

const quoteIdentifier = (name: string): string => {
  if (!SAFE_IDENTIFIER.test(name)) {
    throw new Error(`非法标识符：${name}`)
  }
  return `"${name}"`
}

const computeMigrationsDigest = (): string => {
  const hash = createHash("sha256")
  const entries = readdirSync(MIGRATIONS_FOLDER, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted()
  for (const dir of entries) {
    const file = join(MIGRATIONS_FOLDER, dir, "migration.sql")
    if (existsSync(file)) {
      hash.update(dir)
      hash.update("\0")
      hash.update(readFileSync(file))
      hash.update("\0")
    }
  }
  return `watchpost-migrations:${hash.digest("hex").slice(0, 32)}`
}

const readTestTarget = Effect.fnUntraced(function* () {
  loadEnvFile(join(WORKSPACE_ROOT, ".env"))
  const cfg = yield* envConfig.pipe(
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv()),
    Effect.orDie,
  )
  const explicit = Option.filter(cfg.testDatabaseUrl, (value) => value.trim() !== "")
  const rawUrl = Option.isSome(explicit) ? explicit.value : secretValue("DATABASE_URL")
  const parsed = new URL(rawUrl)
  if (!cfg.ci && Option.isNone(explicit) && !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`测试数据库仅允许本机实例，收到主机：${parsed.hostname}`)
  }
  return { base: parsed, rebuildTemplate: cfg.rebuildTemplate }
})

const databaseUrlFor = (base: URL, name: string): Redacted.Redacted => {
  const next = new URL(base.toString())
  next.pathname = `/${name}`
  return Redacted.make(next.toString())
}

const describeTarget = (base: URL): string => `${base.hostname}:${base.port || "5432"}`

const connectFailure = (base: URL) => (defect: unknown) =>
  Effect.die(
    new Error(
      `无法连接测试 PostgreSQL（${describeTarget(base)}），请先启动本地数据库（wsl.exe -- docker compose up -d --wait）`,
      { cause: defect },
    ),
  )

const runOnAdmin = <A>(
  base: URL,
  effect: Effect.Effect<A, never, Db | Database>,
): Effect.Effect<A> => {
  const adminUrl = databaseUrlFor(base, "postgres")
  return Effect.scoped(
    Layer.build(live({ url: adminUrl, maxConnections: 1 })).pipe(
      Effect.catchDefect(connectFailure(base)),
      Effect.flatMap((context) => Effect.provideContext(effect, context)),
    ),
  )
}

const realDelay = (ms: number): Effect.Effect<void> =>
  Effect.promise(
    () =>
      new Promise<void>((done) => {
        setTimeout(done, ms)
      }),
  )

const dropDatabase = Effect.fnUntraced(function* (name: string) {
  const safe = assertTestIdentifier(name)
  const db = yield* Db
  yield* db
    .execute(sql.raw(`DROP DATABASE IF EXISTS ${quoteIdentifier(safe)} WITH (FORCE)`))
    .pipe(Effect.orDie)
})

const terminateConnections = Effect.fnUntraced(function* (name: string) {
  const safe = assertTestIdentifier(name)
  const db = yield* Db
  yield* db
    .execute(
      sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${safe} AND pid <> pg_backend_pid()`,
    )
    .pipe(Effect.orDie)
})

const listLingeringTestDatabases = Effect.fnUntraced(function* () {
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`SELECT datname FROM pg_database WHERE starts_with(datname, ${DATABASE_PREFIX}) AND datname <> ${TEMPLATE_DATABASE}`,
    )
    .pipe(Effect.orDie)
  const rows = yield* Schema.decodeUnknownEffect(Schema.Array(DatabaseNameRowSchema))(
    result.rows,
  ).pipe(Effect.orDie)
  return rows.map((row) => row.datname)
})

const cleanupLingeringOnAdmin = Effect.fnUntraced(function* () {
  const databases = yield* listLingeringTestDatabases()
  for (const name of databases) {
    yield* dropDatabase(name)
  }
})

const readTemplateCommentOnAdmin = Effect.fnUntraced(function* () {
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = ${TEMPLATE_DATABASE}`,
    )
    .pipe(Effect.orDie)
  const rows = yield* Schema.decodeUnknownEffect(Schema.Array(TemplateCommentRowSchema))(
    result.rows,
  ).pipe(Effect.orDie)
  const first = rows[0]
  if (first === undefined) return Option.none<string>()
  return Option.fromNullOr(first.comment)
})

const setTemplateCommentOnAdmin = Effect.fnUntraced(function* (comment: string) {
  if (!SAFE_COMMENT.test(comment)) {
    throw new Error(`非法模板库注释：${comment}`)
  }
  const db = yield* Db
  yield* terminateConnections(TEMPLATE_DATABASE)
  yield* db
    .execute(sql.raw(`COMMENT ON DATABASE ${quoteIdentifier(TEMPLATE_DATABASE)} IS '${comment}'`))
    .pipe(Effect.orDie)
})

const resetTemplateOnAdmin = Effect.fnUntraced(function* () {
  const db = yield* Db
  yield* dropDatabase(TEMPLATE_DATABASE)
  yield* db
    .execute(sql.raw(`CREATE DATABASE ${quoteIdentifier(TEMPLATE_DATABASE)}`))
    .pipe(Effect.orDie)
})

const cloneOnce = Effect.fnUntraced(function* (safe: string) {
  const db = yield* Db
  yield* db.execute(
    sql.raw(
      `CREATE DATABASE ${quoteIdentifier(safe)} TEMPLATE ${quoteIdentifier(TEMPLATE_DATABASE)}`,
    ),
  )
})

const cloneWithRetry = Effect.fnUntraced(function* (safe: string) {
  for (let attempt = 1; ; attempt += 1) {
    const exit = yield* Effect.exit(cloneOnce(safe))
    if (Exit.isSuccess(exit)) return undefined
    if (attempt >= CLONE_MAX_ATTEMPTS) {
      return yield* Effect.failCause(exit.cause).pipe(Effect.orDie)
    }
    yield* terminateConnections(TEMPLATE_DATABASE)
    yield* realDelay(CLONE_RETRY_DELAY_MS)
  }
})

const cloneFromTemplateOnAdmin = Effect.fnUntraced(function* (name: string) {
  const safe = assertTestIdentifier(name)
  const db = yield* Db
  yield* db.execute(sql`SELECT pg_advisory_lock(${TEMPLATE_LOCK_KEY})`).pipe(Effect.orDie)
  yield* cloneWithRetry(safe).pipe(
    Effect.ensuring(
      db.execute(sql`SELECT pg_advisory_unlock(${TEMPLATE_LOCK_KEY})`).pipe(Effect.ignore),
    ),
  )
})

const checkAndPrepareOnAdmin = Effect.fnUntraced(function* (options: {
  readonly digest: string
  readonly rebuildTemplate: boolean
}) {
  yield* cleanupLingeringOnAdmin()
  if (!options.rebuildTemplate) {
    const existing = yield* readTemplateCommentOnAdmin()
    if (Option.isSome(existing) && existing.value === options.digest) {
      return false
    }
  }
  yield* resetTemplateOnAdmin()
  return true
})

export const prepareTemplateDatabase = Effect.fn("testing.prepareTemplateDatabase")(function* () {
  const { base, rebuildTemplate } = yield* readTestTarget()
  const digest = computeMigrationsDigest()
  const needsMigration = yield* runOnAdmin(
    base,
    checkAndPrepareOnAdmin({ digest, rebuildTemplate }),
  )
  if (!needsMigration) return
  yield* migrate({
    url: databaseUrlFor(base, TEMPLATE_DATABASE),
    migrationsFolder: MIGRATIONS_FOLDER,
  })
  yield* runOnAdmin(base, setTemplateCommentOnAdmin(digest))
})

export const cleanupTestDatabases = Effect.fn("testing.cleanupTestDatabases")(function* () {
  const { base } = yield* readTestTarget()
  yield* runOnAdmin(base, cleanupLingeringOnAdmin())
})

const truncatePublicTables = Effect.fn("testing.truncatePublicTables")(function* () {
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__drizzle_migrations' ORDER BY tablename`,
    )
    .pipe(Effect.orDie)
  const rows = yield* Schema.decodeUnknownEffect(Schema.Array(TableNameRowSchema))(
    result.rows,
  ).pipe(Effect.orDie)
  if (rows.length === 0) return
  const tables = rows.map((row) => quoteIdentifier(row.tablename)).join(", ")
  yield* db.execute(sql.raw(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`)).pipe(Effect.orDie)
})

export class TestDatabase extends Context.Service<
  TestDatabase,
  {
    readonly name: string
    readonly url: Redacted.Redacted
    readonly truncate: Effect.Effect<void>
  }
>()("watchpost/testing/TestDatabase") {}

const makeTestDatabaseService = (name: string, url: Redacted.Redacted) =>
  Layer.effect(
    TestDatabase,
    Effect.gen(function* () {
      const db = yield* Db
      return TestDatabase.of({
        name,
        url,
        truncate: truncatePublicTables().pipe(Effect.provideService(Db, db)),
      })
    }),
  )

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
    const dbLayer = live({ url })
    return Layer.provideMerge(makeTestDatabaseService(name, url), dbLayer)
  }),
)

export const cleanDatabaseLayer: Layer.Layer<never, never, TestDatabase> = Layer.effectDiscard(
  Effect.gen(function* () {
    const db = yield* TestDatabase
    yield* db.truncate
  }),
)

export interface TestPostgresOptions {
  readonly clock?: "live" | "test"
  readonly truncateEach?: boolean
}

export const withTestPostgres = (
  name: string,
  body: (it: Vitest.MethodsNonLive<TestPostgresServices>) => void,
  options?: TestPostgresOptions,
): void => {
  const excludeTestServices = (options?.clock ?? "live") === "live"
  const truncateEach = options?.truncateEach ?? true

  vitestLayer(testPostgresLayer, { excludeTestServices })(name, (outerIt) => {
    if (truncateEach) {
      outerIt.layer(cleanDatabaseLayer, { buildPerTest: true })(body)
      return
    }
    body(outerIt)
  })
}

export const withTestPostgresLayer = <R, E>(
  name: string,
  extend: Layer.Layer<R, E, TestPostgresServices>,
  body: (it: Vitest.MethodsNonLive<TestPostgresServices | R>) => void,
  options?: TestPostgresOptions,
): void => {
  const combinedLayer = Layer.provideMerge(extend, testPostgresLayer)
  const excludeTestServices = (options?.clock ?? "live") === "live"
  const truncateEach = options?.truncateEach ?? true

  vitestLayer(combinedLayer, { excludeTestServices })(name, (outerIt) => {
    if (truncateEach) {
      outerIt.layer(cleanDatabaseLayer, { buildPerTest: true })(body)
      return
    }
    body(outerIt)
  })
}
