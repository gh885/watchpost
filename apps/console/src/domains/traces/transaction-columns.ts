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

export const transactionColumnLabel = (t: TFunction<"traces">, key: NumericSortKey): string => {
  switch (key) {
    case "tpm":
      return t("columns.tpm")
    case "p50":
      return t("columns.p50")
    case "p75":
      return t("columns.p75")
    case "p95":
      return t("columns.p95")
    case "p99":
      return t("columns.p99")
    case "failure_rate":
      return t("columns.failureRate")
    case "apdex":
      return t("columns.apdex")
    case "users":
      return t("columns.users")
    case "user_misery":
      return t("columns.userMisery")
    default:
      return key satisfies never
  }
}
