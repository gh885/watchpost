import type { TransactionSort, TransactionSummaryItem } from "@watchpost/contract"
import type { TFunction } from "i18next"

import {
  formatApdex,
  formatDurationColumn,
  formatMisery,
  formatRate,
  formatTpm,
  formatTraceCount,
} from "./format.ts"

export type NumericSortKey = Exclude<TransactionSort, "count" | "avg">

export interface NumericTransactionColumn {
  readonly key: NumericSortKey
  readonly field: keyof TransactionSummaryItem
  readonly format: (value: number, locale: string) => string
}

export const NUMERIC_COLUMNS: readonly NumericTransactionColumn[] = [
  { key: "tpm", field: "tpm", format: formatTpm },
  { key: "p50", field: "p50", format: formatDurationColumn },
  { key: "p75", field: "p75", format: formatDurationColumn },
  { key: "p95", field: "p95", format: formatDurationColumn },
  { key: "p99", field: "p99", format: formatDurationColumn },
  { key: "failure_rate", field: "failure_rate", format: formatRate },
  { key: "apdex", field: "apdex", format: formatApdex },
  { key: "users", field: "user_count", format: formatTraceCount },
  { key: "user_misery", field: "user_misery", format: formatMisery },
]

type TracesLabel = (t: TFunction<"traces">) => string

const columnLabels: Readonly<Record<NumericSortKey, TracesLabel>> = {
  tpm: (t: TFunction<"traces">) => t("columns.tpm"),
  p50: (t: TFunction<"traces">) => t("columns.p50"),
  p75: (t: TFunction<"traces">) => t("columns.p75"),
  p95: (t: TFunction<"traces">) => t("columns.p95"),
  p99: (t: TFunction<"traces">) => t("columns.p99"),
  failure_rate: (t: TFunction<"traces">) => t("columns.failureRate"),
  apdex: (t: TFunction<"traces">) => t("columns.apdex"),
  users: (t: TFunction<"traces">) => t("columns.users"),
  user_misery: (t: TFunction<"traces">) => t("columns.userMisery"),
}

export const transactionColumnLabel = (t: TFunction<"traces">, key: NumericSortKey): string =>
  columnLabels[key](t)
