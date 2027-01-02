import { createColumnHelper } from "@tanstack/react-table"
import type { AuditLogEntry } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import {
  DataTable,
  type consoleTableFeatures,
  useDataTable,
} from "@/components/data-table/data-table.tsx"

import { auditActionLabel, auditActorLabel } from "./labels.ts"

const columnHelper = createColumnHelper<typeof consoleTableFeatures, AuditLogEntry>()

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

  const table = useDataTable({
    key: "audit-log-table",
    columns,
    data: entries,
    getRowId: (entry) => entry.id,
  })

  return <DataTable table={table} density="compact" virtualize={{ estimateRowHeight: 45 }} />
}
