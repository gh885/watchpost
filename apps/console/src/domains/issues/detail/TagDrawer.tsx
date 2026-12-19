import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { useQuery } from "@tanstack/react-query"
import type { IssueTagSort } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { issueQueries } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/lib/object.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryError } from "#/shared/query/feedback.tsx"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Progress,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/index.ts"

const SORT_OPTIONS = [
  { field: "count", asc: "count", desc: "-count" },
  { field: "value", asc: "value", desc: "-value" },
  { field: "last_seen", asc: "last_seen", desc: "-last_seen" },
] as const satisfies readonly {
  readonly field: string
  readonly asc: IssueTagSort
  readonly desc: IssueTagSort
}[]
const shareOf = (count: number, total: number) => (total === 0 ? 0 : (count / total) * 100)

export function IssueTagDrawer({
  projectId,
  issueId,
  environment,
  start,
  end,
  tagKey,
  tagSort,
  onOpenChange,
  onTagKeyChange,
  onSortChange,
}: {
  readonly projectId: string
  readonly issueId: string
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly tagKey: string | undefined
  readonly tagSort: IssueTagSort
  readonly onOpenChange: (open: boolean) => void
  readonly onTagKeyChange: (tagKey: string | undefined) => void
  readonly onSortChange: (sort: IssueTagSort) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const [search, setSearch] = useState("")
  const query = useQuery(
    issueQueries.tags(
      projectId,
      issueId,
      compact({
        environment,
        start,
        end,
        key: tagKey,
        search: search === "" ? undefined : search,
        sort: tagSort,
        offset: 0,
      }),
    ),
  )
  const tags = query.data?.tags ?? []
  const sortDescending = tagSort.startsWith("-")
  const sortField = sortDescending ? tagSort.slice(1) : tagSort

  return (
    <Drawer
      open
      modal={false}
      swipeDirection="right"
      onOpenChange={(open) => {
        if (!open) onOpenChange(false)
      }}
    >
      <DrawerContent>
        <div className="console-issue-detail-tag-drawer flex min-h-0 flex-1 flex-col border-l bg-card">
          <div className="flex h-header shrink-0 items-center gap-2 border-b px-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onOpenChange(false)
              }}
            >
              <IconClose aria-hidden="true" className="size-3.5" />
              <span>{t("detail.tags.close")}</span>
            </Button>
            <DrawerTitle className="text-sm font-medium">
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent text-foreground data-[active=false]:text-link"
                onClick={() => {
                  onTagKeyChange(undefined)
                }}
                data-active={tagKey === undefined}
              >
                {t("detail.tags.allTags")}
              </button>
              {tagKey !== undefined && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="text-muted-foreground">{tagKey}</span>
                </>
              )}
            </DrawerTitle>
          </div>
          <div className="console-issue-detail-tag-drawer-toolbar flex shrink-0 items-center gap-2 px-4 py-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t("detail.tags.filter")}
            />
            <div className="console-issue-detail-tag-drawer-sort flex shrink-0 items-center gap-1">
              {SORT_OPTIONS.map((option) => {
                const active = option.field === sortField
                return (
                  <Button
                    key={option.field}
                    variant="ghost"
                    size="sm"
                    aria-pressed={active}
                    data-active={active}
                    onClick={() => {
                      onSortChange(active && sortDescending ? option.asc : option.desc)
                    }}
                  >
                    {t(`detail.tags.sort.${option.field}`)}
                    {active && (
                      <IconChevron
                        aria-hidden="true"
                        size="xs"
                        direction={sortDescending ? "down" : "up"}
                      />
                    )}
                  </Button>
                )
              })}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
            {query.isPending ? (
              <div className="flex flex-col gap-3 p-8">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : query.isLoadingError ? (
              <QueryError
                onRetry={() => {
                  void query.refetch()
                }}
              />
            ) : query.data.tags.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("detail.tags.empty")}</EmptyTitle>
                  <EmptyDescription>{t("detail.tags.emptyDescription")}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : tagKey === undefined ? (
              <div className="grid grid-cols-2 gap-2">
                {query.data.tags.map((tag) => (
                  <button
                    key={tag.key}
                    type="button"
                    className="flex cursor-pointer flex-col gap-1 rounded-md border bg-background px-3 py-2 text-start hover:border-border-strong"
                    onClick={() => {
                      onTagKeyChange(tag.key)
                    }}
                  >
                    <span className="font-medium text-foreground">{tag.key}</span>
                    <span className="flex flex-col gap-1">
                      {tag.values.slice(0, 3).map((value) => {
                        const share = shareOf(value.count, tag.total)
                        return (
                          <span
                            key={value.value}
                            className="console-issue-detail-tag-card-row grid items-center gap-x-1.5 gap-y-1"
                          >
                            <span className="truncate text-foreground">{value.value}</span>
                            <span className="text-xs text-muted-foreground">
                              {t("detail.tags.percent", { value: Math.round(share) })}
                            </span>
                            <span className="console-issue-detail-tags-progress col-span-full block">
                              <Progress value={share} />
                            </span>
                          </span>
                        )
                      })}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <Table data-density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("detail.tags.value")}</TableHead>
                    <TableHead scope="col">{t("detail.tags.lastSeen")}</TableHead>
                    <TableHead scope="col" className="text-right">
                      {t("detail.tags.count")}
                    </TableHead>
                    <TableHead scope="col">{t("detail.tags.share")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(query.data.tags[0]?.values ?? []).map((value) => {
                    const share = shareOf(value.count, query.data.tags[0]?.total ?? 0)
                    return (
                      <TableRow key={value.value}>
                        <TableCell className="max-w-xs truncate" title={value.value}>
                          {value.value}
                        </TableCell>
                        <TableCell>{formatTime(value.last_seen, i18n.language)}</TableCell>
                        <TableCell className="text-right tabular-nums">{value.count}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums">
                              {t("detail.tags.percent", { value: Math.round(share) })}
                            </span>
                            <span className="console-issue-detail-tags-progress block w-15 shrink-0">
                              <Progress value={share} />
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </div>
          <p className="m-0 shrink-0 border-t px-4 py-2 text-xs text-muted-foreground">
            {t("detail.tags.results", {
              count: tagKey === undefined ? tags.length : (tags[0]?.values.length ?? 0),
              events: query.data?.total ?? 0,
            })}
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
