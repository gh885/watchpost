import {
  DATABASE_STATEMENT_SORT_VALUES,
  DEFAULT_DATABASE_DIAGNOSTICS_LIMIT,
  DatabaseDiagnosticsLimitSchema,
  DatabaseDiagnosticsSchema,
  databaseDiagnostics,
} from "@watchpost/postgres/diagnostics"
import { Effect } from "effect"
import { Command, Flag } from "effect/cli"

import { printJson, withCliError } from "../cli.ts"

const printDiagnostics = printJson(DatabaseDiagnosticsSchema)

const diagnostics = Command.make(
  "diagnostics",
  {
    limit: Flag.Int("limit").pipe(
      Flag.withSchema(DatabaseDiagnosticsLimitSchema),
      Flag.withDefault(DEFAULT_DATABASE_DIAGNOSTICS_LIMIT),
      Flag.withDescription("查询、表与活动会话各自最多返回的条数"),
    ),
    sort: Flag.Literals("sort", DATABASE_STATEMENT_SORT_VALUES).pipe(
      Flag.withDefault("time"),
      Flag.withDescription("查询按累计耗时、调用数、读块、临时写块或 WAL 排序"),
    ),
    includeQueryText: Flag.Boolean("include-query-text").pipe(
      Flag.withDefault(false),
      Flag.withDescription("显式输出代表 SQL，可能包含敏感字面量与标识符"),
    ),
  },
  (options) => withCliError(Effect.flatMap(databaseDiagnostics(options), printDiagnostics)),
).pipe(Command.withDescription("只读查看当前库查询、表、阻塞与集群 I/O/WAL 统计"))

export const databaseCommand = Command.make("database").pipe(
  Command.withDescription("数据库诊断"),
  Command.withSubcommands([diagnostics]),
)
