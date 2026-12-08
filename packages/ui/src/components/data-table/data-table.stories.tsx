import { useMemo, useState } from "react"

import preview from "../../../.storybook/preview.tsx"
import { Badge } from "../ui/badge.tsx"
import {
  createDataTableColumnHelper,
  createDataTableSelectionColumn,
  DataTable,
  DataTablePagination,
  useDataTable,
  type RowSelectionState,
  type SortingState,
} from "./data-table.tsx"

interface IssueRow {
  id: string
  title: string
  count: number
  level: "error" | "warning" | "info"
}

const rows: IssueRow[] = [
  {
    id: "WATCH-1024",
    title: "TypeError: cannot read property 'id' of undefined",
    count: 128,
    level: "error",
  },
  {
    id: "WATCH-1023",
    title: "Unhandled promise rejection in relay ingestion",
    count: 41,
    level: "error",
  },
  { id: "WATCH-1019", title: "Slow query on eventstore insert", count: 12, level: "warning" },
  { id: "WATCH-1011", title: "Missing envelope header user-agent", count: 7, level: "info" },
  { id: "WATCH-1008", title: "Connection reset by peer in worker", count: 96, level: "error" },
  { id: "WATCH-1002", title: "Quota exceeded for project relay", count: 3, level: "warning" },
]

const helper = createDataTableColumnHelper<IssueRow>()

const columns = helper.columns([
  helper.accessor("id", {
    header: "ID",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.id}</span>
    ),
  }),
  helper.accessor("title", {
    header: "标题",
    cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <Badge variant={row.original.level === "error" ? "destructive" : "outline"}>
          {row.original.level}
        </Badge>
        <span>{row.original.title}</span>
      </span>
    ),
  }),
  helper.accessor("count", {
    header: "事件",
    meta: { align: "right" },
    cell: ({ row }) => <span className="tabular-nums">{row.original.count}</span>,
  }),
])

const selectionColumns = helper.columns([
  createDataTableSelectionColumn<IssueRow>({
    selectAllLabel: "全选",
    selectRowLabel: (row) => `选择 ${row.id}`,
  }),
  ...columns,
])

const paginationLabels = {
  firstPage: "第一页",
  previousPage: "上一页",
  nextPage: "下一页",
  lastPage: "最后一页",
  rowsPerPage: "每页行数",
}

function ManualSortingDemo() {
  const [sorting, setSorting] = useState<SortingState>([{ id: "count", desc: true }])
  const sorted = useMemo(() => {
    const active = sorting[0]
    if (!active) return rows
    const direction = active.desc ? -1 : 1
    return [...rows].sort((a, b) => {
      if (active.id === "count") return (a.count - b.count) * direction
      return a.id.localeCompare(b.id) * direction
    })
  }, [sorting])
  const table = useDataTable({
    columns,
    data: sorted,
    manualSorting: true,
    sorting,
    onSortingChange: setSorting,
    getRowId: (row) => row.id,
  })
  return (
    <div className="flex flex-col gap-4">
      <DataTable table={table} />
      <p className="text-sm text-muted-foreground">
        当前排序:{" "}
        {sorting.map((entry) => `${entry.id} ${entry.desc ? "降序" : "升序"}`).join(", ") || "无"}
      </p>
    </div>
  )
}

const meta = preview.meta({
  render: () => (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      initialState={{ pagination: { pageIndex: 0, pageSize: 5 } }}
    />
  ),
})

export const Default = meta.story({})

export const SelectionAndPagination = meta.story({
  render: () => {
    function SelectionDemo() {
      const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
      const table = useDataTable({
        columns: selectionColumns,
        data: rows,
        getRowId: (row) => row.id,
        rowSelection,
        onRowSelectionChange: setRowSelection,
        initialState: { pagination: { pageIndex: 0, pageSize: 5 } },
      })
      return (
        <div className="flex flex-col gap-4">
          <DataTable table={table} density="compact" />
          <DataTablePagination
            table={table}
            labels={paginationLabels}
            pageSizeOptions={[5, 10]}
            formatPage={(pageIndex, pageCount) => `第 ${pageIndex + 1} / ${pageCount} 页`}
            formatSelection={(selected, total) => `已选 ${selected} / ${total}`}
          />
        </div>
      )
    }
    return <SelectionDemo />
  },
})

export const ManualSorting = meta.story({
  render: () => <ManualSortingDemo />,
})

export const Empty = meta.story({
  render: () => (
    <DataTable
      columns={columns}
      data={[]}
      getRowId={(row) => row.id}
      emptyMessage={<div className="py-12 text-center text-sm">没有匹配的事件</div>}
    />
  ),
})

export const Loading = meta.story({
  render: () => <DataTable columns={columns} data={rows} isLoading />,
})

export default meta
