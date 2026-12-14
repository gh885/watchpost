import { IconArrow } from "@sentry/icons/arrow"
import { IconChevron } from "@sentry/icons/chevron"
import {
  columnFilteringFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createExpandedRowModel,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_equalsString,
  filterFn_inNumberRange,
  metaHelper,
  filterFn_includesString,
  functionalUpdate,
  globalFilteringFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type ExpandedState,
  type OnChangeFn,
  type PaginationState,
  type ReactTable,
  type Row,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type TableState,
} from "@tanstack/react-table"
import { cn } from "cn"
import * as React from "react"

import { Button } from "@/components/ui/button.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"
import { Spinner } from "@/components/ui/spinner.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

const DEFAULT_PAGE_SIZE_OPTIONS: readonly number[] = [10, 20, 30, 40, 50]

export type DataTableColumnMeta = {
  align?: "left" | "center" | "right"
  sortable?: boolean
  headerClassName?: string
  cellClassName?: string
  columnClassName?: string
  flexible?: boolean
}

export const dataTableFeatures = tableFeatures({
  columnFilteringFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  globalFilteringFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  expandedRowModel: createExpandedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
    equalsString: filterFn_equalsString,
    inNumberRange: filterFn_inNumberRange,
  },
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  columnMeta: metaHelper<DataTableColumnMeta>(),
})

export type DataTableFeatures = typeof dataTableFeatures
export type DataTableColumnDef<TData extends RowData> = ColumnDef<DataTableFeatures, TData>
export type DataTableInstance<TData extends RowData> = ReactTable<DataTableFeatures, TData>
export type DataTableRow<TData extends RowData> = Row<DataTableFeatures, TData>
export type DataTableColumn<TData extends RowData, TValue = unknown> = Column<
  DataTableFeatures,
  TData,
  TValue
>

export {
  functionalUpdate,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type ExpandedState,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
}

export function createDataTableColumnHelper<TData extends RowData>() {
  return createColumnHelper<DataTableFeatures, TData>()
}

export interface UseDataTableOptions<TData extends RowData> {
  columns: readonly DataTableColumnDef<TData>[]
  data: readonly TData[]
  getRowId?:
    | ((originalRow: TData, index: number, parent?: DataTableRow<TData>) => string)
    | undefined
  getSubRows?: (originalRow: TData, index: number) => readonly TData[] | undefined
  initialState?: Partial<TableState<DataTableFeatures>> | undefined
  sorting?: SortingState | undefined
  onSortingChange?: OnChangeFn<SortingState> | undefined
  columnFilters?: ColumnFiltersState | undefined
  onColumnFiltersChange?: OnChangeFn<ColumnFiltersState> | undefined
  globalFilter?: string | undefined
  onGlobalFilterChange?: OnChangeFn<string> | undefined
  pagination?: PaginationState | undefined
  onPaginationChange?: OnChangeFn<PaginationState> | undefined
  rowSelection?: RowSelectionState | undefined
  onRowSelectionChange?: OnChangeFn<RowSelectionState> | undefined
  columnVisibility?: ColumnVisibilityState | undefined
  onColumnVisibilityChange?: OnChangeFn<ColumnVisibilityState> | undefined
  expanded?: ExpandedState | undefined
  onExpandedChange?: OnChangeFn<ExpandedState> | undefined
  manualSorting?: boolean | undefined
  manualFiltering?: boolean | undefined
  manualPagination?: boolean | undefined
  manualExpanding?: boolean | undefined
  pageCount?: number | undefined
  rowCount?: number | undefined
}

export function useDataTable<TData extends RowData>({
  columns,
  data,
  getRowId,
  getSubRows,
  initialState,
  sorting: controlledSorting,
  onSortingChange: controlledSortingChange,
  columnFilters: controlledColumnFilters,
  onColumnFiltersChange: controlledColumnFiltersChange,
  globalFilter: controlledGlobalFilter,
  onGlobalFilterChange: controlledGlobalFilterChange,
  pagination: controlledPagination,
  onPaginationChange: controlledPaginationChange,
  rowSelection: controlledRowSelection,
  onRowSelectionChange: controlledRowSelectionChange,
  columnVisibility: controlledColumnVisibility,
  onColumnVisibilityChange: controlledColumnVisibilityChange,
  expanded: controlledExpanded,
  onExpandedChange: controlledExpandedChange,
  manualSorting,
  manualFiltering,
  manualPagination,
  manualExpanding,
  pageCount,
  rowCount,
}: UseDataTableOptions<TData>): DataTableInstance<TData> {
  const [sorting, setSorting] = React.useState<SortingState>(() => initialState?.sorting ?? [])
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    () => initialState?.columnFilters ?? [],
  )
  const [globalFilter, setGlobalFilter] = React.useState<string>(() => {
    const initialFilter: unknown = initialState?.globalFilter
    return typeof initialFilter === "string" ? initialFilter : ""
  })
  const [pagination, setPagination] = React.useState<PaginationState>(
    () => initialState?.pagination ?? { pageIndex: 0, pageSize: 10 },
  )
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>(
    () => initialState?.rowSelection ?? {},
  )
  const [columnVisibility, setColumnVisibility] = React.useState<ColumnVisibilityState>(
    () => initialState?.columnVisibility ?? {},
  )
  const [expanded, setExpanded] = React.useState<ExpandedState>(() => initialState?.expanded ?? {})

  return useTable({
    features: dataTableFeatures,
    columns,
    data,
    ...(getRowId === undefined ? {} : { getRowId }),
    ...(getSubRows === undefined ? {} : { getSubRows }),
    ...(initialState === undefined ? {} : { initialState }),
    ...(manualSorting === undefined ? {} : { manualSorting }),
    ...(manualFiltering === undefined ? {} : { manualFiltering }),
    ...(manualPagination === undefined ? {} : { manualPagination }),
    ...(manualExpanding === undefined ? {} : { manualExpanding }),
    ...(pageCount === undefined ? {} : { pageCount }),
    ...(rowCount === undefined ? {} : { rowCount }),
    state: {
      sorting: controlledSorting ?? sorting,
      columnFilters: controlledColumnFilters ?? columnFilters,
      globalFilter: controlledGlobalFilter ?? globalFilter,
      pagination: controlledPagination ?? pagination,
      rowSelection: controlledRowSelection ?? rowSelection,
      columnVisibility: controlledColumnVisibility ?? columnVisibility,
      expanded: controlledExpanded ?? expanded,
    },
    onSortingChange: controlledSortingChange ?? setSorting,
    onColumnFiltersChange: controlledColumnFiltersChange ?? setColumnFilters,
    onGlobalFilterChange: controlledGlobalFilterChange ?? setGlobalFilter,
    onPaginationChange: controlledPaginationChange ?? setPagination,
    onRowSelectionChange: controlledRowSelectionChange ?? setRowSelection,
    onColumnVisibilityChange: controlledColumnVisibilityChange ?? setColumnVisibility,
    onExpandedChange: controlledExpandedChange ?? setExpanded,
  })
}

function getAriaSort(sorted: false | "asc" | "desc"): "ascending" | "descending" | undefined {
  if (sorted === "asc") return "ascending"
  if (sorted === "desc") return "descending"
  return undefined
}

function alignClass(align: DataTableColumnMeta["align"]) {
  if (align === "right") return "text-right"
  if (align === "center") return "text-center"
  return undefined
}

function justifyClass(align: DataTableColumnMeta["align"]) {
  if (align === "right") return "justify-end"
  if (align === "center") return "justify-center"
  return undefined
}

function DataTableSortButton<TData extends RowData, TValue>({
  column,
  children,
}: {
  column: DataTableColumn<TData, TValue>
  children: React.ReactNode
}) {
  const sorted = column.getIsSorted()
  return (
    <button
      type="button"
      data-slot="data-table-sort-button"
      onClick={column.getToggleSortingHandler()}
      className={cn(
        justifyClass(column.columnDef.meta?.align),
        "flex max-w-full min-w-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 outline-none focus-visible:shadow-ring-inset",
      )}
    >
      <span className="truncate">{children}</span>
      {sorted !== false ? (
        <IconArrow
          aria-hidden="true"
          direction={sorted === "desc" ? "down" : "up"}
          size="xs"
          className="shrink-0"
        />
      ) : null}
    </button>
  )
}

export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: {
  column: DataTableColumn<TData, TValue>
  title: React.ReactNode
  className?: string
}) {
  if (!column.getCanSort()) {
    return (
      <div className={cn("flex min-w-0 items-center", className)}>
        <span className="truncate">{title}</span>
      </div>
    )
  }
  return (
    <div className={cn("flex min-w-0 items-center", className)}>
      <DataTableSortButton column={column}>{title}</DataTableSortButton>
    </div>
  )
}

export function createDataTableSelectionColumn<TData extends RowData>({
  selectAllLabel,
  selectRowLabel,
}: {
  selectAllLabel: string
  selectRowLabel: string | ((row: TData) => string)
}): DataTableColumnDef<TData> {
  return {
    id: "select",
    enableSorting: false,
    enableHiding: false,
    header: ({ table }) => {
      const allPageSelected = table.getIsAllPageRowsSelected()
      return (
        <Checkbox
          aria-label={selectAllLabel}
          checked={allPageSelected}
          indeterminate={table.getIsSomePageRowsSelected() && !allPageSelected}
          onCheckedChange={(checked) => {
            table.toggleAllPageRowsSelected(checked)
          }}
        />
      )
    },
    cell: ({ row }) => (
      <Checkbox
        aria-label={
          typeof selectRowLabel === "function" ? selectRowLabel(row.original) : selectRowLabel
        }
        checked={row.getIsSelected()}
        disabled={!row.getCanSelect()}
        onCheckedChange={(checked) => {
          row.toggleSelected(checked)
        }}
      />
    ),
  }
}

export interface DataTableLabels {
  firstPage: string
  previousPage: string
  nextPage: string
  lastPage: string
  rowsPerPage?: string
}

export function DataTablePagination<TData extends RowData>({
  table,
  labels,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  formatPage,
  formatSelection,
  className,
}: {
  table: DataTableInstance<TData>
  labels: DataTableLabels
  pageSizeOptions?: readonly number[]
  formatPage?: (pageIndex: number, pageCount: number) => React.ReactNode
  formatSelection?: (selectedCount: number, totalCount: number) => React.ReactNode
  className?: string
}) {
  const { pageIndex, pageSize } = table.state.pagination
  const pageCount = table.getPageCount()
  const showPageSize = labels.rowsPerPage !== undefined && pageSizeOptions.length > 0
  return (
    <div
      data-slot="data-table-pagination"
      className={cn("flex flex-wrap items-center justify-between gap-4", className)}
    >
      <div className="text-sm text-muted-foreground">
        {formatSelection?.(
          table.getFilteredSelectedRowModel().rows.length,
          table.getFilteredRowModel().rows.length,
        )}
      </div>
      <div className="flex flex-wrap items-center gap-6">
        {showPageSize ? (
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{labels.rowsPerPage}</span>
            <Select
              value={`${pageSize}`}
              onValueChange={(value) => {
                if (value !== null) table.setPageSize(Number(value))
              }}
            >
              <SelectTrigger size="sm" className="w-18">
                <SelectValue />
              </SelectTrigger>
              <SelectContent side="top">
                {pageSizeOptions.map((option) => (
                  <SelectItem key={option} value={`${option}`}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {formatPage ? (
          <div className="min-w-25 text-center text-sm font-medium">
            {formatPage(pageIndex, pageCount)}
          </div>
        ) : null}
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={labels.firstPage}
            onClick={() => {
              table.firstPage()
            }}
            disabled={!table.getCanPreviousPage()}
          >
            <IconChevron aria-hidden="true" direction="left" isDouble />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={labels.previousPage}
            onClick={() => {
              table.previousPage()
            }}
            disabled={!table.getCanPreviousPage()}
          >
            <IconChevron aria-hidden="true" direction="left" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={labels.nextPage}
            onClick={() => {
              table.nextPage()
            }}
            disabled={!table.getCanNextPage()}
          >
            <IconChevron aria-hidden="true" direction="right" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={labels.lastPage}
            onClick={() => {
              table.lastPage()
            }}
            disabled={!table.getCanNextPage()}
          >
            <IconChevron aria-hidden="true" direction="right" isDouble />
          </Button>
        </div>
      </div>
    </div>
  )
}

export interface DataTableViewProps<TData extends RowData> {
  table: DataTableInstance<TData>
  density?: "default" | "compact" | undefined
  fixedLayout?: boolean | undefined
  stickyHeader?: boolean | undefined
  isLoading?: boolean | undefined
  error?: React.ReactNode | undefined
  emptyMessage?: React.ReactNode | undefined
  onRowClick?:
    | ((row: DataTableRow<TData>, event: React.MouseEvent<HTMLTableRowElement>) => void)
    | undefined
  className?: string | undefined
  tableClassName?: string | undefined
  headerClassName?: string | undefined
  renderHeader?: ((table: DataTableInstance<TData>) => React.ReactNode) | undefined
  "aria-label"?: string | undefined
}

export function DataTableView<TData extends RowData>({
  table,
  density = "default",
  fixedLayout = false,
  stickyHeader = false,
  isLoading = false,
  error,
  emptyMessage,
  onRowClick,
  className,
  tableClassName,
  headerClassName,
  renderHeader,
  "aria-label": ariaLabel,
}: DataTableViewProps<TData>) {
  const rows = table.getRowModel().rows
  const leafColumns = table.getVisibleLeafColumns()
  const columnCount = Math.max(leafColumns.length, 1)
  const statusRow =
    error !== undefined && error !== null ? (
      <TableRow>
        <TableCell colSpan={columnCount} data-slot="data-table-status-cell">
          <div className="flex min-h-44 items-center justify-center text-center text-muted-foreground">
            {error}
          </div>
        </TableCell>
      </TableRow>
    ) : isLoading ? (
      <TableRow>
        <TableCell colSpan={columnCount} data-slot="data-table-status-cell">
          <div className="flex min-h-44 items-center justify-center text-center text-muted-foreground">
            <Spinner />
          </div>
        </TableCell>
      </TableRow>
    ) : rows.length === 0 && emptyMessage !== undefined ? (
      <TableRow>
        <TableCell colSpan={columnCount} data-slot="data-table-status-cell">
          <div className="flex min-h-44 items-center justify-center text-center text-muted-foreground">
            {emptyMessage}
          </div>
        </TableCell>
      </TableRow>
    ) : null

  return (
    <div data-slot="data-table" className={className}>
      <Table
        aria-label={ariaLabel}
        data-density={density === "compact" ? "compact" : undefined}
        data-sticky-header={stickyHeader || undefined}
        className={cn(fixedLayout && "table-fixed", tableClassName)}
      >
        {fixedLayout ? (
          <colgroup>
            {leafColumns.map((column) => (
              <col
                key={column.id}
                className={column.columnDef.meta?.columnClassName}
                style={{
                  width: column.columnDef.meta?.flexible === true ? undefined : column.getSize(),
                }}
              />
            ))}
          </colgroup>
        ) : null}
        <TableHeader className={headerClassName}>
          {renderHeader?.(table) ??
            table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const column = header.column
                  const meta = column.columnDef.meta
                  const sorted = column.getIsSorted()
                  const headerDef = column.columnDef.header
                  const sortable =
                    meta?.sortable ?? (column.getCanSort() && typeof headerDef === "string")
                  return (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      rowSpan={header.rowSpan}
                      aria-sort={getAriaSort(sorted)}
                      className={cn(alignClass(meta?.align), meta?.headerClassName)}
                    >
                      {header.isPlaceholder ? null : sortable ? (
                        <DataTableSortButton column={column}>
                          <table.FlexRender header={header} />
                        </DataTableSortButton>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
        </TableHeader>
        <TableBody>
          {statusRow ??
            rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                className={onRowClick ? "cursor-pointer" : undefined}
                onClick={
                  onRowClick
                    ? (event) => {
                        onRowClick(row, event)
                      }
                    : undefined
                }
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn(alignClass(meta?.align), meta?.cellClassName)}
                    >
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </div>
  )
}

export type DataTableProps<TData extends RowData> = Omit<DataTableViewProps<TData>, "table"> &
  UseDataTableOptions<TData>
export type DataTableExternalProps<TData extends RowData> = Omit<
  DataTableViewProps<TData>,
  "table"
> & {
  table: DataTableInstance<TData>
  columns?: never
  data?: never
}

function OwnedDataTable<TData extends RowData>({
  density,
  fixedLayout,
  stickyHeader,
  isLoading,
  error,
  emptyMessage,
  onRowClick,
  className,
  tableClassName,
  headerClassName,
  renderHeader,
  "aria-label": ariaLabel,
  ...options
}: DataTableProps<TData>) {
  const table = useDataTable(options)
  return (
    <DataTableView
      table={table}
      density={density}
      fixedLayout={fixedLayout}
      stickyHeader={stickyHeader}
      isLoading={isLoading}
      error={error}
      emptyMessage={emptyMessage}
      onRowClick={onRowClick}
      className={className}
      tableClassName={tableClassName}
      headerClassName={headerClassName}
      renderHeader={renderHeader}
      aria-label={ariaLabel}
    />
  )
}

export function DataTable<TData extends RowData>(
  props: DataTableProps<TData> | DataTableExternalProps<TData>,
) {
  if ("table" in props) {
    const { table, ...viewProps } = props
    return <DataTableView table={table} {...viewProps} />
  }
  return <OwnedDataTable {...props} />
}
