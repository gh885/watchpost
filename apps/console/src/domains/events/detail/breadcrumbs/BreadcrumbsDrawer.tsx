import { IconClock } from "@sentry/icons/clock"
import { IconClose } from "@sentry/icons/close"
import { IconFilter } from "@sentry/icons/filter"
import { IconSearch } from "@sentry/icons/search"
import { IconSort } from "@sentry/icons/sort"
import { IconTimer } from "@sentry/icons/timer"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { EventMenuChoice } from "#/domains/events/detail/MenuChoice.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

import { CopyDropdown, FilterMenu } from "./BreadcrumbControls.tsx"
import { BreadcrumbTimeline } from "./BreadcrumbTimeline.tsx"
import { breadcrumbFilterOptions, filterAndSortBreadcrumbs } from "./filter.ts"
import type { BreadcrumbSort, BreadcrumbTimeDisplay } from "./format.ts"
import type { BreadcrumbView } from "./parse.ts"

export function BreadcrumbsDrawer({
  open,
  onOpenChange,
  focusSearch,
  crumbs,
  locale,
  sort,
  onSortChange,
  timeDisplay,
  onTimeDisplayChange,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly focusSearch: boolean
  readonly crumbs: readonly BreadcrumbView[]
  readonly locale: string
  readonly sort: BreadcrumbSort
  readonly onSortChange: (sort: BreadcrumbSort) => void
  readonly timeDisplay: BreadcrumbTimeDisplay
  readonly onTimeDisplayChange: (display: BreadcrumbTimeDisplay) => void
}) {
  const { t } = useTranslation("issues")
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState<readonly string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const filterOptions = breadcrumbFilterOptions(crumbs, t)

  const displayCrumbs = filterAndSortBreadcrumbs(crumbs, { sort, filters, search })

  const toggleFilter = (value: string, checked: boolean) => {
    setFilters((current) =>
      checked ? [...current, value] : current.filter((entry) => entry !== value),
    )
  }

  return (
    <Drawer
      open={open}
      modal={false}
      swipeDirection="right"
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onOpenChange(false)
      }}
    >
      <DrawerContent initialFocus={focusSearch ? () => searchRef.current : undefined}>
        <div className="console-issue-detail-breadcrumbs-drawer flex min-h-0 flex-1 flex-col">
          <header className="console-issue-detail-breadcrumbs-drawer-header">
            <button
              type="button"
              className="console-issue-detail-breadcrumbs-drawer-close"
              aria-label={t("detail.breadcrumbs.close")}
              onClick={() => {
                onOpenChange(false)
              }}
            >
              <IconClose aria-hidden="true" size="xs" />
              <span>{t("detail.breadcrumbs.close")}</span>
            </button>
            <div
              className="console-issue-detail-breadcrumbs-drawer-header-bar"
              aria-hidden="true"
            />
            <DrawerTitle>{t("detail.event.breadcrumbs")}</DrawerTitle>
          </header>
          <div className="console-issue-detail-breadcrumbs-drawer-toolbar">
            <div className="console-issue-detail-breadcrumbs-search">
              <input
                ref={searchRef}
                className="console-issue-detail-breadcrumbs-search-input"
                aria-label={t("detail.breadcrumbs.searchAll")}
                placeholder={t("detail.breadcrumbs.filterPlaceholder")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                }}
              />
              <span className="console-issue-detail-breadcrumbs-search-trailing" aria-hidden="true">
                <IconSearch size="xs" />
              </span>
            </div>
            <div className="console-issue-detail-breadcrumbs-drawer-actions">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.filterAll")}
                      title={t("detail.breadcrumbs.filter")}
                    />
                  }
                >
                  <span className="console-issue-detail-breadcrumbs-tool-icon">
                    <IconFilter aria-hidden="true" size="sm" />
                    {filters.length > 0 && <span>{filters.length}</span>}
                  </span>
                </DropdownMenuTrigger>
                <FilterMenu
                  options={filterOptions}
                  filters={filters}
                  onToggle={toggleFilter}
                  onClear={() => {
                    setFilters([])
                  }}
                />
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.sortAll")}
                      title={t("detail.breadcrumbs.sort")}
                    />
                  }
                >
                  <IconSort aria-hidden="true" size="sm" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <div className="console-issue-detail-stack-menu">
                    <EventMenuChoice
                      selected={sort === "newest"}
                      onClick={() => {
                        onSortChange("newest")
                      }}
                    >
                      {t("detail.breadcrumbs.newest")}
                    </EventMenuChoice>
                    <EventMenuChoice
                      selected={sort === "oldest"}
                      onClick={() => {
                        onSortChange("oldest")
                      }}
                    >
                      {t("detail.breadcrumbs.oldest")}
                    </EventMenuChoice>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.timeAll")}
                      title={t("detail.breadcrumbs.timeFormat")}
                    />
                  }
                >
                  {timeDisplay === "absolute" ? (
                    <IconClock aria-hidden="true" size="sm" />
                  ) : (
                    <IconTimer aria-hidden="true" size="sm" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <div className="console-issue-detail-stack-menu">
                    <EventMenuChoice
                      selected={timeDisplay === "relative"}
                      onClick={() => {
                        onTimeDisplayChange("relative")
                      }}
                    >
                      {t("detail.breadcrumbs.relative")}
                    </EventMenuChoice>
                    <EventMenuChoice
                      selected={timeDisplay === "absolute"}
                      onClick={() => {
                        onTimeDisplayChange("absolute")
                      }}
                    >
                      {t("detail.breadcrumbs.absolute")}
                    </EventMenuChoice>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <CopyDropdown crumbs={displayCrumbs} size="default" />
            </div>
          </div>
          <aside className="console-issue-detail-breadcrumbs-drawer-body">
            {displayCrumbs.length === 0 ? (
              <div className="console-issue-detail-breadcrumbs-empty">
                <span>{t("detail.breadcrumbs.empty")}</span>
                <button
                  type="button"
                  className="console-issue-detail-breadcrumbs-empty-action"
                  onClick={() => {
                    setFilters([])
                    setSearch("")
                  }}
                >
                  {t("detail.breadcrumbs.clearFilters")}
                </button>
              </div>
            ) : (
              <BreadcrumbTimeline
                crumbs={displayCrumbs}
                locale={locale}
                timeDisplay={timeDisplay}
                fullyExpanded
                continueLine={false}
              />
            )}
          </aside>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
