import { Schema } from "effect"

export const DEFAULT_DATABASE_DIAGNOSTICS_LIMIT = 20
const MAX_DATABASE_DIAGNOSTICS_LIMIT = 100
export const DATABASE_STATEMENT_SORT_VALUES = ["time", "calls", "reads", "temp", "wal"] as const
export const DatabaseDiagnosticsLimitSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_DATABASE_DIAGNOSTICS_LIMIT }),
)

export type DatabaseDiagnosticsOptions = {
  readonly limit: number
  readonly sort: (typeof DATABASE_STATEMENT_SORT_VALUES)[number]
  readonly includeQueryText: boolean
}

const optionalCounter = Schema.OptionFromNullOr(Schema.String)
const optionalTimestamp = Schema.OptionFromNullOr(Schema.Finite)

export const DatabaseSettingsSchema = Schema.Struct({
  collectedAt: Schema.Finite,
  serverVersion: Schema.String,
  availableVersion: Schema.OptionFromNullOr(Schema.String),
  installedVersion: Schema.OptionFromNullOr(Schema.String),
  extensionSchema: Schema.OptionFromNullOr(Schema.String),
  sharedPreloadLibraries: Schema.String,
  computeQueryId: Schema.String,
  statementTrack: Schema.OptionFromNullOr(Schema.String),
  trackPlanning: Schema.OptionFromNullOr(Schema.String),
  trackUtility: Schema.OptionFromNullOr(Schema.String),
  trackIoTiming: Schema.String,
  trackWalIoTiming: Schema.String,
  pendingRestart: Schema.Boolean,
})

export const StatementEntrySchema = Schema.Struct({
  userId: Schema.Int,
  queryId: Schema.OptionFromNullOr(Schema.String),
  topLevel: Schema.Boolean,
  query: Schema.OptionFromNullOr(Schema.String),
  calls: Schema.String,
  totalExecMilliseconds: Schema.Finite,
  meanExecMilliseconds: Schema.Finite,
  maxExecMilliseconds: Schema.Finite,
  rows: Schema.String,
  sharedBlocksHit: Schema.String,
  sharedBlocksRead: Schema.String,
  tempBlocksWritten: Schema.String,
  walBytes: Schema.String,
  statsSince: Schema.Finite,
})

export const StatementInfoSchema = Schema.Struct({
  deallocations: Schema.String,
  statsReset: Schema.Finite,
})

export const StatementDiagnosticsSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("ready"),
    clusterInfo: StatementInfoSchema,
    entries: Schema.Array(StatementEntrySchema),
  }),
  Schema.Struct({
    state: Schema.Literals([
      "unavailable",
      "not_installed",
      "restart_required",
      "query_id_disabled",
      "tracking_disabled",
    ]),
  }),
])

export const DatabaseCountersSchema = Schema.Struct({
  backends: Schema.Int,
  commits: Schema.String,
  rollbacks: Schema.String,
  blocksRead: Schema.String,
  blocksHit: Schema.String,
  tempBytes: Schema.String,
  deadlocks: Schema.String,
  statsReset: optionalTimestamp,
})

export const TableDiagnosticsSchema = Schema.Struct({
  schema: Schema.String,
  table: Schema.String,
  liveTuplesEstimate: Schema.String,
  deadTuplesEstimate: Schema.String,
  modifiedSinceAnalyzeEstimate: Schema.String,
  lastAutovacuum: optionalTimestamp,
  lastAutoanalyze: optionalTimestamp,
  autovacuumCount: Schema.String,
})

export const ActivityDiagnosticsSchema = Schema.Struct({
  pid: Schema.Int,
  state: Schema.OptionFromNullOr(Schema.String),
  waitEventType: Schema.OptionFromNullOr(Schema.String),
  waitEvent: Schema.OptionFromNullOr(Schema.String),
  transactionAgeSeconds: optionalTimestamp,
  blockingPids: Schema.Array(Schema.Int),
})

export const IoDiagnosticsSchema = Schema.Struct({
  backendType: Schema.String,
  object: Schema.String,
  context: Schema.String,
  reads: optionalCounter,
  readBytes: optionalCounter,
  writes: optionalCounter,
  writeBytes: optionalCounter,
  hits: optionalCounter,
  evictions: optionalCounter,
  fsyncs: optionalCounter,
  statsReset: Schema.Finite,
})

export const WalDiagnosticsSchema = Schema.Struct({
  records: Schema.String,
  fullPageImages: Schema.String,
  bytes: Schema.String,
  buffersFull: Schema.String,
  statsReset: Schema.Finite,
})

export const DatabaseDiagnosticsSchema = Schema.Struct({
  settings: DatabaseSettingsSchema,
  statements: StatementDiagnosticsSchema,
  database: DatabaseCountersSchema,
  tables: Schema.Array(TableDiagnosticsSchema),
  activity: Schema.Array(ActivityDiagnosticsSchema),
  cluster: Schema.Struct({ io: Schema.Array(IoDiagnosticsSchema), wal: WalDiagnosticsSchema }),
})
