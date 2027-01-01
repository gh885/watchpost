import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { useQuery } from "@tanstack/react-query"
import type { IssueId, IssueTagSort, ProjectId } from "@watchpost/contract"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { issueQueries } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/object.ts"
import { QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"

import { TagOverviewGrid, TagValuesTable } from "./TagDrawerViews.tsx"

const SORT_OPTIONS = [
  { field: "count", asc: "count", desc: "-count" },
  { field: "value", asc: "value", desc: "-value" },
  { field: "last_seen", asc: "last_seen", desc: "-last_seen" },
] as const satisfies readonly {
  readonly field: string
  readonly asc: IssueTagSort
  readonly desc: IssueTagSort
}[]

type TagSortField = (typeof SORT_OPTIONS)[number]["field"]

function tagSortLabel(t: TFunction<"issues">, field: TagSortField): string {
  switch (field) {
    case "count":
      return t("detail.tags.sort.count")
    case "value":
      return t("detail.tags.sort.value")
    case "last_seen":
      return t("detail.tags.sort.last_seen")
    default:
      return field satisfies never
  }
}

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
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly tagKey: string | undefined
  readonly tagSort: IssueTagSort
  readonly onOpenChange: (open: boolean) => void
  readonly onTagKeyChange: (tagKey: string | undefined) => void
  readonly onSortChange: (sort: IssueTagSort) => void
}) {
  const { t } = useTranslation("issues")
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
            <DrawerClose render={<Button variant="ghost" size="sm" />}>
              <IconClose aria-hidden="true" className="size-3.5" />
              <span>{t("detail.tags.close")}</span>
            </DrawerClose>
            <DrawerTitle className="text-sm font-medium">
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    {tagKey === undefined ? (
                      <BreadcrumbPage>{t("detail.tags.allTags")}</BreadcrumbPage>
                    ) : (
                      <Button
                        variant="link"
                        size="xs"
                        className="h-auto text-sm font-medium"
                        onClick={() => {
                          onTagKeyChange(undefined)
                        }}
                      >
                        {t("detail.tags.allTags")}
                      </Button>
                    )}
                  </BreadcrumbItem>
                  {tagKey !== undefined && (
                    <>
                      <BreadcrumbSeparator>/</BreadcrumbSeparator>
                      <BreadcrumbItem>
                        <BreadcrumbPage>{tagKey}</BreadcrumbPage>
                      </BreadcrumbItem>
                    </>
                  )}
                </BreadcrumbList>
              </Breadcrumb>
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
                    {tagSortLabel(t, option.field)}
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
          <ScrollArea className="min-h-0 flex-1">
            <div className="px-4 pb-4">
              {query.isPending ? (
                <QueryPendingSkeleton />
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
                <TagOverviewGrid tags={query.data.tags} onSelectTag={onTagKeyChange} />
              ) : (
                <TagValuesTable tag={query.data.tags[0]} />
              )}
            </div>
          </ScrollArea>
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
