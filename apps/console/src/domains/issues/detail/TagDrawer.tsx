import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { useQuery } from "@tanstack/react-query"
import type { IssueTagSort } from "@watchpost/contract"
import type { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { issueTagsQueryOptions } from "#/domains/issues/queries.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerTitle,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Progress,
} from "@/index.ts"

const SORT_FIELDS = ["count", "value", "last_seen"] as const

type SortField = (typeof SORT_FIELDS)[number]

const sortValue = (field: SortField, descending: boolean): IssueTagSort =>
  descending ? `-${field}` : field

export function IssueTagDrawer({
  userId,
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
  readonly userId: Option.Option<string>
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
    issueTagsQueryOptions(userId, projectId, issueId, {
      environment,
      start,
      end,
      key: tagKey,
      search: search === "" ? undefined : search,
      sort: tagSort,
      offset: 0,
    }),
  )
  const tags = query.data?.tags ?? []
  const total = query.data?.total ?? 0
  const sortField = tagSort.startsWith("-") ? tagSort.slice(1) : tagSort
  const sortDescending = tagSort.startsWith("-")

  function toggleSort(field: SortField) {
    onSortChange(sortValue(field, field !== sortField || !sortDescending))
  }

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
        <div className="console-issue-detail-tag-drawer">
          <div className="console-issue-detail-tag-drawer-header">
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
                className="console-issue-detail-tag-drawer-crumb"
                onClick={() => {
                  onTagKeyChange(undefined)
                }}
                data-active={tagKey === undefined}
              >
                {t("detail.tags.allTags")}
              </button>
              {tagKey === undefined ? null : (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="console-issue-detail-tag-drawer-current">{tagKey}</span>
                </>
              )}
            </DrawerTitle>
          </div>
          <div className="console-issue-detail-tag-drawer-toolbar">
            <InputGroup>
              <InputGroupAddon>
                <IconSearch aria-hidden="true" className="size-4" />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={t("detail.tags.filter")}
                placeholder={t("detail.tags.filter")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                }}
              />
            </InputGroup>
            <div className="console-issue-detail-tag-drawer-sort">
              {SORT_FIELDS.map((field) => (
                <Button
                  key={field}
                  variant="ghost"
                  size="sm"
                  aria-pressed={field === sortField}
                  data-active={field === sortField}
                  onClick={() => {
                    toggleSort(field)
                  }}
                >
                  {t(`detail.tags.sort.${field}`)}
                  {field === sortField ? (
                    <IconChevron
                      aria-hidden="true"
                      size="xs"
                      direction={sortDescending ? "down" : "up"}
                    />
                  ) : null}
                </Button>
              ))}
            </div>
          </div>
          <div className="console-issue-detail-tag-drawer-body">
            {query.isPending ? (
              <QueryState pending />
            ) : query.isError ? (
              <QueryState
                error={query.error}
                onRetry={() => {
                  void query.refetch()
                }}
              />
            ) : tags.length === 0 ? (
              <QueryState
                emptyTitle={t("detail.tags.empty")}
                emptyDescription={t("detail.tags.emptyDescription")}
              />
            ) : tagKey === undefined ? (
              <div className="console-issue-detail-tag-grid">
                {tags.map((tag) => (
                  <button
                    key={tag.key}
                    type="button"
                    className="console-issue-detail-tag-card"
                    onClick={() => {
                      onTagKeyChange(tag.key)
                    }}
                  >
                    <span className="console-issue-detail-tag-card-key">{tag.key}</span>
                    <span className="console-issue-detail-tag-card-values">
                      {tag.values.slice(0, 3).map((value) => {
                        const share = tag.total === 0 ? 0 : (value.count / tag.total) * 100
                        return (
                          <span key={value.value} className="console-issue-detail-tag-card-row">
                            <span className="console-issue-detail-tag-card-value">
                              {value.value}
                            </span>
                            <span className="console-issue-detail-tag-card-share">
                              {t("detail.tags.percent", { value: Math.round(share) })}
                            </span>
                            <span className="console-issue-detail-tag-card-progress">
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
              <table className="console-issue-detail-tag-table">
                <thead>
                  <tr>
                    <th scope="col">{t("detail.tags.value")}</th>
                    <th scope="col">{t("detail.tags.lastSeen")}</th>
                    <th scope="col" data-align="end">
                      {t("detail.tags.count")}
                    </th>
                    <th scope="col">{t("detail.tags.share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(tags[0]?.values ?? []).map((value) => {
                    const tagTotal = tags[0]?.total ?? 0
                    const share = tagTotal === 0 ? 0 : (value.count / tagTotal) * 100
                    return (
                      <tr key={value.value}>
                        <td title={value.value}>{value.value}</td>
                        <td>{formatTime(value.last_seen, i18n.language)}</td>
                        <td data-align="end">{value.count}</td>
                        <td className="console-issue-detail-tags-share">
                          <span>{t("detail.tags.percent", { value: Math.round(share) })}</span>
                          <span className="console-issue-detail-tags-progress">
                            <Progress value={share} />
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          <p className="console-issue-detail-tag-drawer-footer">
            {t("detail.tags.results", {
              count: tagKey === undefined ? tags.length : (tags[0]?.values.length ?? 0),
              events: total,
            })}
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
