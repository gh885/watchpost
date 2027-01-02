import { IconArrow } from "@sentry/icons/arrow"
import {
  columnSizingFeature,
  createTableHook,
  metaHelper,
  tableFeatures,
  type Cell,
  type Column,
  type ReactTable,
  type Row,
  type RowData,
  type SortDirection,
  type TableFeatures,
  type TableOptions,
} from "@tanstack/react-table"
import { useTanStackTableDevtools } from "@tanstack/react-table-devtools"
import {
  column_getCanResize,
  column_getCanSort,
  column_getIsResizing,
  column_getIsSorted,
  column_getIsVisible,
  column_getSize,
  column_getToggleSortingHandler,
  column_resetSize,
  header_getResizeHandler,
  row_getIsSelected,
  row_getVisibleCells,
} from "@tanstack/react-table/static-functions"
import { useVirtualizer } from "@tanstack/react-virtual"
import { cn } from "cn"
import * as React from "react"

import { useScrollElement } from "@/components/scroll/scroll-container.tsx"
import { Spinner } from "@/components/ui/spinner.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

const DEFAULT_VIRTUAL_OVERSCAN = 6

export type DataTableColumnMeta = {
  readonly align?: "left" | "center" | "right"
  readonly flexible?: boolean
  readonly columnClassName?: string
  readonly headerClassName?: string
  readonly cellClassName?: string
}

export type DataTableVirtualizeOptions = {
  readonly estimateRowHeight: number
  readonly overscan?: number
}

export const dataTableColumnMeta = metaHelper<DataTableColumnMeta>()

export const consoleTableFeatures = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const { useAppTable, createAppColumnHelper } = createTableHook({ features: consoleTableFeatures })

export const createConsoleColumnHelper = createAppColumnHelper

export function useDataTable<TData extends RowData>(
  options: Omit<TableOptions<typeof consoleTableFeatures, TData>, "features">,
) {
  const table = useAppTable(options)
  useTanStackTableDevtools(table)
  return table
}

export interface DataTableProps<TFeatures extends TableFeatures, TData extends RowData> {
  readonly table: ReactTable<TFeatures, TData>
  readonly density?: "default" | "compact"
  readonly fixedLayout?: boolean
  readonly truncateCells?: boolean
  readonly stickyHeader?: boolean
  readonly columnDividers?: boolean
  readonly isLoading?: boolean
  readonly error?: React.ReactNode
  readonly empty?: React.ReactNode
  readonly headerRow?: React.ReactNode
  readonly virtualize?: DataTableVirtualizeOptions
  readonly onRowClick?: (
    row: Row<TFeatures, TData>,
    event: React.MouseEvent<HTMLTableRowElement>,
  ) => void
  readonly isRowSelected?: (row: Row<TFeatures, TData>) => boolean
  readonly getCellTitle?: (cell: Cell<TFeatures, TData>) => string | undefined
  readonly className?: string
  readonly tableClassName?: string
  readonly headerClassName?: string
  readonly "aria-label"?: string
}

function isColumnMeta(value: unknown): value is DataTableColumnMeta {
  return typeof value === "object" && value !== null
}

function getColumnMeta<TFeatures extends TableFeatures, TData extends RowData>(
  column: Column<TFeatures, TData>,
): DataTableColumnMeta | undefined {
  const meta: unknown = column.columnDef.meta
  return isColumnMeta(meta) ? meta : undefined
}

function getAriaSort(sorted: false | SortDirection): "ascending" | "descending" | undefined {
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

type RowInteraction<TFeatures extends TableFeatures, TData extends RowData> = {
  readonly table: ReactTable<TFeatures, TData>
  readonly hasVisibility: boolean
  readonly hasSelection: boolean
  readonly shouldTruncateCells: boolean
  readonly isRowSelected?: ((row: Row<TFeatures, TData>) => boolean) | undefined
  readonly onRowClick?:
    | ((row: Row<TFeatures, TData>, event: React.MouseEvent<HTMLTableRowElement>) => void)
    | undefined
  readonly getCellTitle?: ((cell: Cell<TFeatures, TData>) => string | undefined) | undefined
}

function isRowSelectedNow<TFeatures extends TableFeatures, TData extends RowData>(
  row: Row<TFeatures, TData>,
  { hasSelection, isRowSelected }: RowInteraction<TFeatures, TData>,
): boolean {
  return (isRowSelected?.(row) ?? false) || (hasSelection && row_getIsSelected(row))
}

function DataTableRow<TFeatures extends TableFeatures, TData extends RowData>({
  row,
  selected,
  interaction,
  index,
  measureElement,
}: {
  readonly row: Row<TFeatures, TData>
  readonly selected: boolean
  readonly interaction: RowInteraction<TFeatures, TData>
  readonly index?: number
  readonly measureElement?: React.Ref<HTMLTableRowElement>
}) {
  const { table, hasVisibility, shouldTruncateCells, onRowClick, getCellTitle } = interaction
  const cells = hasVisibility ? row_getVisibleCells(row) : row.getAllCells()
  return (
    <TableRow
      ref={measureElement}
      data-index={index}
      data-state={selected ? "selected" : undefined}
      className={onRowClick ? "cursor-pointer" : undefined}
      onClick={
        onRowClick
          ? (event) => {
              onRowClick(row, event)
            }
          : undefined
      }
    >
      {cells.map((cell) => {
        const meta = getColumnMeta(cell.column)
        return (
          <TableCell
            key={cell.id}
            data-column={cell.column.id}
            title={getCellTitle?.(cell)}
            className={cn(
              shouldTruncateCells && "truncate",
              alignClass(meta?.align),
              meta?.cellClassName,
            )}
          >
            <table.FlexRender cell={cell} />
          </TableCell>
        )
      })}
    </TableRow>
  )
}

function TableSpacerRow({
  height,
  columnCount,
}: {
  readonly height: number
  readonly columnCount: number
}) {
  return (
    <tr aria-hidden="true" className="border-0">
      <td
        aria-hidden="true"
        colSpan={columnCount}
        className="p-0"
        style={{ height: `${height}px` }}
      />
    </tr>
  )
}

function VirtualDataTableBody<TFeatures extends TableFeatures, TData extends RowData>({
  rows,
  columnCount,
  virtualize,
  interaction,
}: {
  readonly rows: readonly Row<TFeatures, TData>[]
  readonly columnCount: number
  readonly virtualize: DataTableVirtualizeOptions
  readonly interaction: RowInteraction<TFeatures, TData>
}) {
  const scrollElement = useScrollElement()
  // eslint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => virtualize.estimateRowHeight,
    overscan: virtualize.overscan ?? DEFAULT_VIRTUAL_OVERSCAN,
    useFlushSync: false,
  })
  const virtualItems = virtualizer.getVirtualItems()
  const first = virtualItems[0]
  const last = virtualItems[virtualItems.length - 1]

  if (first === undefined || last === undefined) {
    return (
      <TableBody>
        {rows.map((row) => (
          <DataTableRow
            key={row.id}
            row={row}
            selected={isRowSelectedNow(row, interaction)}
            interaction={interaction}
          />
        ))}
      </TableBody>
    )
  }

  const paddingBottom = Math.max(virtualizer.getTotalSize() - last.end, 0)
  return (
    <TableBody>
      {first.start > 0 ? <TableSpacerRow height={first.start} columnCount={columnCount} /> : null}
      {virtualItems.map((virtualItem) => {
        const row = rows[virtualItem.index]
        if (row === undefined) return null
        return (
          <DataTableRow
            key={row.id}
            row={row}
            index={virtualItem.index}
            measureElement={virtualizer.measureElement}
            selected={isRowSelectedNow(row, interaction)}
            interaction={interaction}
          />
        )
      })}
      {paddingBottom > 0 ? (
        <TableSpacerRow height={paddingBottom} columnCount={columnCount} />
      ) : null}
    </TableBody>
  )
}

export function DataTable<TFeatures extends TableFeatures, TData extends RowData>({
  table,
  density = "default",
  fixedLayout = false,
  truncateCells,
  stickyHeader = false,
  columnDividers = false,
  isLoading = false,
  error,
  empty,
  headerRow,
  virtualize,
  onRowClick,
  isRowSelected,
  getCellTitle,
  className,
  tableClassName,
  headerClassName,
  "aria-label": ariaLabel,
}: DataTableProps<TFeatures, TData>) {
  const features = table.options.features
  const hasVisibility = "columnVisibilityFeature" in features
  const hasSorting = "rowSortingFeature" in features
  const hasSizing = "columnSizingFeature" in features
  const hasResizing = "columnResizingFeature" in features
  const hasSelection = "rowSelectionFeature" in features
  const shouldTruncateCells = truncateCells ?? fixedLayout

  const rows = table.getRowModel().rows
  const leafColumns = hasVisibility
    ? table.getAllLeafColumns().filter((column) => column_getIsVisible(column))
    : table.getAllLeafColumns()
  const columnCount = Math.max(leafColumns.length, 1)
  const hasFlexibleColumn = leafColumns.some((column) => getColumnMeta(column)?.flexible === true)
  const totalSize =
    fixedLayout && !hasFlexibleColumn && hasSizing
      ? leafColumns.reduce((sum, column) => sum + column_getSize(column), 0)
      : undefined

  const emptyContent = rows.length === 0 ? (empty ?? null) : null
  const statusContent = error ?? (isLoading ? <Spinner /> : emptyContent)
  const interaction: RowInteraction<TFeatures, TData> = {
    table,
    hasVisibility,
    hasSelection,
    shouldTruncateCells,
    isRowSelected,
    onRowClick,
    getCellTitle,
  }

  return (
    <div data-slot="data-table" className={className}>
      <Table
        aria-label={ariaLabel}
        data-density={density === "compact" ? "compact" : undefined}
        data-sticky-header={stickyHeader || undefined}
        data-column-dividers={columnDividers || undefined}
        className={cn(
          fixedLayout && "table-fixed",
          totalSize !== undefined && "min-w-full",
          tableClassName,
        )}
        style={totalSize === undefined ? undefined : { width: `${totalSize}px` }}
      >
        {fixedLayout ? (
          <colgroup>
            {leafColumns.map((column) => {
              const meta = getColumnMeta(column)
              const size =
                meta?.flexible === true || !hasSizing ? undefined : column_getSize(column)
              return (
                <col
                  key={column.id}
                  data-column={column.id}
                  className={meta?.columnClassName}
                  style={size === undefined ? undefined : { width: `${size}px` }}
                />
              )
            })}
          </colgroup>
        ) : null}
        <TableHeader className={headerClassName}>
          {headerRow ??
            table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const column = header.column
                  const meta = getColumnMeta(column)
                  const canSort = hasSorting && column_getCanSort(column)
                  const sorted = hasSorting ? column_getIsSorted(column) : false
                  const canResize =
                    !header.isPlaceholder && hasResizing && column_getCanResize(column)
                  const isResizing = canResize && column_getIsResizing(column)
                  const headerDef = column.columnDef.header
                  const sortLabel = typeof headerDef === "string" ? headerDef : column.id
                  return (
                    <TableHead
                      key={header.id}
                      scope="col"
                      colSpan={header.colSpan}
                      rowSpan={header.rowSpan}
                      data-column={column.id}
                      aria-sort={getAriaSort(sorted)}
                      className={cn(
                        canResize && "relative",
                        canResize && "select-none",
                        alignClass(meta?.align),
                        meta?.headerClassName,
                      )}
                    >
                      {!header.isPlaceholder &&
                        (canSort ? (
                          <button
                            type="button"
                            aria-label={sortLabel}
                            data-slot="data-table-sort-button"
                            onClick={column_getToggleSortingHandler(column)}
                            className={cn(
                              justifyClass(meta?.align),
                              "inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 outline-none focus-visible:shadow-ring-inset",
                            )}
                          >
                            <span className="truncate">
                              <table.FlexRender header={header} />
                            </span>
                            {sorted !== false ? (
                              <IconArrow
                                aria-hidden="true"
                                direction={sorted === "desc" ? "down" : "up"}
                                size="xs"
                                className="shrink-0"
                              />
                            ) : null}
                          </button>
                        ) : (
                          <table.FlexRender header={header} />
                        ))}
                      {canResize ? (
                        <span
                          role="separator"
                          aria-orientation="vertical"
                          aria-hidden="true"
                          data-slot="data-table-resize-handle"
                          data-resizing={isResizing || undefined}
                          onMouseDown={header_getResizeHandler(header)}
                          onTouchStart={header_getResizeHandler(header)}
                          onDoubleClick={() => {
                            if (hasSizing) column_resetSize(column)
                          }}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-border-strong data-[resizing]:bg-accent-foreground"
                        />
                      ) : null}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
        </TableHeader>
        {virtualize !== undefined && statusContent === null ? (
          <VirtualDataTableBody
            rows={rows}
            columnCount={columnCount}
            virtualize={virtualize}
            interaction={interaction}
          />
        ) : (
          <TableBody>
            {statusContent !== null ? (
              <TableRow>
                <TableCell colSpan={columnCount} data-slot="data-table-status-cell">
                  <div className="flex min-h-36 items-center justify-center text-center text-muted-foreground">
                    {statusContent}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <DataTableRow
                  key={row.id}
                  row={row}
                  selected={isRowSelectedNow(row, interaction)}
                  interaction={interaction}
                />
              ))
            )}
          </TableBody>
        )}
      </Table>
    </div>
  )
}
