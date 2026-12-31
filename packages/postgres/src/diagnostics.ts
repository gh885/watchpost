import { UnavailableError, type CorruptError } from "@watchpost/failure"
import { sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { Database, Db } from "./client.ts"
import {
  ActivityDiagnosticsSchema,
  DatabaseCountersSchema,
  DatabaseDiagnosticsLimitSchema,
  DatabaseSettingsSchema,
  IoDiagnosticsSchema,
  type StatementDiagnosticsSchema,
  StatementEntrySchema,
  StatementInfoSchema,
  TableDiagnosticsSchema,
  WalDiagnosticsSchema,
  type DatabaseDiagnosticsOptions,
} from "./diagnostics-model.ts"
import { atDatabase, atDecode, decodeRows } from "./failure.ts"

export {
  DATABASE_STATEMENT_SORT_VALUES,
  DEFAULT_DATABASE_DIAGNOSTICS_LIMIT,
  DatabaseDiagnosticsLimitSchema,
  DatabaseDiagnosticsSchema,
} from "./diagnostics-model.ts"

const statementDiagnostics = Effect.fnUntraced(function* (
  settings: typeof DatabaseSettingsSchema.Type,
  options: DatabaseDiagnosticsOptions,
): Effect.fn.Return<typeof StatementDiagnosticsSchema.Type, UnavailableError | CorruptError, Db> {
  if (Option.isNone(settings.availableVersion)) return { state: "unavailable" }
  if (Option.isNone(settings.installedVersion) || Option.isNone(settings.extensionSchema)) {
    return { state: "not_installed" }
  }
  if (
    !settings.sharedPreloadLibraries
      .split(",")
      .some((value) => value.trim() === "pg_stat_statements")
  ) {
    return { state: "restart_required" }
  }
  if (settings.computeQueryId === "off") return { state: "query_id_disabled" }
  if (Option.contains(settings.statementTrack, "none")) return { state: "tracking_disabled" }
  const db = yield* Db
  const extensionSchema = settings.extensionSchema.value
  const orderColumn = {
    time: "total_exec_time",
    calls: "calls",
    reads: "shared_blks_read",
    temp: "temp_blks_written",
    wal: "wal_bytes",
  }[options.sort]
  const result = yield* db
    .execute(sql`
    select s.userid::int as "userId", s.queryid::text as "queryId", s.toplevel as "topLevel",
           s.query, s.calls::text, s.total_exec_time as "totalExecMilliseconds",
           s.mean_exec_time as "meanExecMilliseconds", s.max_exec_time as "maxExecMilliseconds",
           s.rows::text, s.shared_blks_hit::text as "sharedBlocksHit",
           s.shared_blks_read::text as "sharedBlocksRead", s.temp_blks_written::text as "tempBlocksWritten",
           s.wal_bytes::text as "walBytes", extract(epoch from s.stats_since)::double precision as "statsSince"
    from ${sql.identifier(extensionSchema)}.pg_stat_statements(${options.includeQueryText}) s
    where s.dbid = (select oid from pg_database where datname = current_database())
    order by s.${sql.identifier(orderColumn)} desc, s.userid, s.queryid, s.toplevel
    limit ${options.limit}
  `)
    .pipe(atDatabase)
  const entries = yield* decodeRows(StatementEntrySchema)(result.rows)
  const info = yield* db
    .execute(sql`
    select dealloc::text as deallocations, extract(epoch from stats_reset)::double precision as "statsReset"
    from ${sql.identifier(extensionSchema)}.pg_stat_statements_info
  `)
    .pipe(atDatabase)
  const [clusterInfo] = yield* decodeRows(StatementInfoSchema)(info.rows)
  if (clusterInfo === undefined)
    return yield* new UnavailableError({ reason: "统计信息没有返回行" })
  return { state: "ready", clusterInfo, entries }
})

export const databaseDiagnostics = Effect.fn("postgres.databaseDiagnostics")(function* (
  options: DatabaseDiagnosticsOptions,
) {
  const limit = yield* Schema.decodeEffect(DatabaseDiagnosticsLimitSchema)(options.limit).pipe(
    atDecode,
  )
  return yield* (yield* Database).transaction(
    Effect.gen(function* () {
      const db = yield* Db
      yield* db.execute(sql`set local transaction read only`).pipe(atDatabase)
      yield* db.execute(sql`set local statement_timeout = '5s'`).pipe(atDatabase)
      yield* db.execute(sql`set local stats_fetch_consistency = 'snapshot'`).pipe(atDatabase)
      const settingsResult = yield* db
        .execute(sql`
      select extract(epoch from clock_timestamp())::double precision as "collectedAt",
             current_setting('server_version') as "serverVersion",
             (select default_version from pg_available_extensions where name = 'pg_stat_statements') as "availableVersion",
             (select extversion from pg_extension where extname = 'pg_stat_statements') as "installedVersion",
             (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_stat_statements') as "extensionSchema",
             current_setting('shared_preload_libraries') as "sharedPreloadLibraries",
             current_setting('compute_query_id') as "computeQueryId",
             current_setting('pg_stat_statements.track', true) as "statementTrack",
             current_setting('pg_stat_statements.track_planning', true) as "trackPlanning",
             current_setting('pg_stat_statements.track_utility', true) as "trackUtility",
             current_setting('track_io_timing') as "trackIoTiming",
             current_setting('track_wal_io_timing') as "trackWalIoTiming",
             exists(select 1 from pg_settings where pending_restart) as "pendingRestart"
    `)
        .pipe(atDatabase)
      const [settings] = yield* decodeRows(DatabaseSettingsSchema)(settingsResult.rows)
      if (settings === undefined)
        return yield* new UnavailableError({ reason: "数据库设置没有返回行" })
      const statements = yield* statementDiagnostics(settings, { ...options, limit })
      const databaseResult = yield* db
        .execute(sql`
      select numbackends as backends, xact_commit::text as commits, xact_rollback::text as rollbacks,
             blks_read::text as "blocksRead", blks_hit::text as "blocksHit",
             temp_bytes::text as "tempBytes", deadlocks::text,
             extract(epoch from stats_reset)::double precision as "statsReset"
      from pg_stat_database where datname = current_database()
    `)
        .pipe(atDatabase)
      const [database] = yield* decodeRows(DatabaseCountersSchema)(databaseResult.rows)
      if (database === undefined)
        return yield* new UnavailableError({ reason: "数据库统计没有返回行" })
      const tablesResult = yield* db
        .execute(sql`
      select schemaname as schema, relname as table,
             n_live_tup::text as "liveTuplesEstimate", n_dead_tup::text as "deadTuplesEstimate",
             n_mod_since_analyze::text as "modifiedSinceAnalyzeEstimate",
             extract(epoch from last_autovacuum)::double precision as "lastAutovacuum",
             extract(epoch from last_autoanalyze)::double precision as "lastAutoanalyze",
             autovacuum_count::text as "autovacuumCount"
      from pg_stat_user_tables order by n_dead_tup desc, schemaname, relname limit ${limit}
    `)
        .pipe(atDatabase)
      const tables = yield* decodeRows(TableDiagnosticsSchema)(tablesResult.rows)
      const activityResult = yield* db
        .execute(sql`
      select pid, state, wait_event_type as "waitEventType", wait_event as "waitEvent",
             extract(epoch from clock_timestamp() - xact_start)::double precision as "transactionAgeSeconds",
             pg_blocking_pids(pid) as "blockingPids"
      from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()
      order by xact_start nulls last, pid limit ${limit}
    `)
        .pipe(atDatabase)
      const activity = yield* decodeRows(ActivityDiagnosticsSchema)(activityResult.rows)
      const ioResult = yield* db
        .execute(sql`
      select backend_type as "backendType", object, context, reads::text, read_bytes::text as "readBytes",
             writes::text, write_bytes::text as "writeBytes", hits::text, evictions::text, fsyncs::text,
             extract(epoch from stats_reset)::double precision as "statsReset"
      from pg_stat_io order by backend_type, object, context
    `)
        .pipe(atDatabase)
      const io = yield* decodeRows(IoDiagnosticsSchema)(ioResult.rows)
      const walResult = yield* db
        .execute(sql`
      select wal_records::text as records, wal_fpi::text as "fullPageImages", wal_bytes::text as bytes,
             wal_buffers_full::text as "buffersFull", extract(epoch from stats_reset)::double precision as "statsReset"
      from pg_stat_wal
    `)
        .pipe(atDatabase)
      const [wal] = yield* decodeRows(WalDiagnosticsSchema)(walResult.rows)
      if (wal === undefined) return yield* new UnavailableError({ reason: "WAL 统计没有返回行" })
      return { settings, statements, database, tables, activity, cluster: { io, wal } }
    }),
  )
})
