import {
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import { useTanStackTableDevtools } from "@tanstack/react-table-devtools"
import type { AuditLogEntry } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { DataTable, dataTableColumnMeta } from "@/components/data-table/data-table.tsx"

import { auditActionLabel, auditActorLabel } from "./labels.ts"

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, AuditLogEntry>()

export function AuditLogTable({ entries }: { readonly entries: readonly AuditLogEntry[] }) {
  const { t, i18n } = useTranslation("settings")
  const columns = columnHelper.columns([
    columnHelper.accessor("occurredAt", {
      header: t("audit.columns.time"),
      cell: ({ row: { original: entry } }) => (
        <span className="tabular-nums">{formatTime(entry.occurredAt, i18n.language)}</span>
      ),
    }),
    columnHelper.accessor("actorLabel", {
      header: t("audit.columns.actor"),
      cell: ({ row: { original: entry } }) => auditActorLabel(t, entry.actorType, entry.actorLabel),
    }),
    columnHelper.accessor("action", {
      header: t("audit.columns.action"),
      cell: ({ row: { original: entry } }) => auditActionLabel(t, entry.action),
    }),
    columnHelper.accessor("targetId", {
      header: t("audit.columns.target"),
      cell: ({ row: { original: entry } }) =>
        Option.getOrUndefined(entry.targetLabel) ??
        Option.getOrUndefined(entry.targetId) ??
        t("audit.noTarget"),
    }),
  ])

  const table = useTable({
    key: "audit-log-table",
    features,
    columns,
    data: entries,
    getRowId: (entry) => entry.id,
  })
  useTanStackTableDevtools(table)

  return <DataTable table={table} density="compact" virtualize={{ estimateRowHeight: 45 }} />
}
