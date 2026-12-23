import { IconClock } from "@sentry/icons/clock"
import { IconClose } from "@sentry/icons/close"
import { IconFilter } from "@sentry/icons/filter"
import { IconSearch } from "@sentry/icons/search"
import { IconSort } from "@sentry/icons/sort"
import { IconTimer } from "@sentry/icons/timer"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button.tsx"
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"
import { Separator } from "@/components/ui/separator.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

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
        <div className="console-issue-detail-breadcrumbs-drawer flex min-h-0 flex-1 flex-col bg-overlay text-foreground">
          <header className="console-issue-detail-breadcrumbs-drawer-header sticky top-0 z-10 flex h-header shrink-0 items-center border-b border-border bg-card px-3 py-1.5">
            <DrawerClose
              render={
                <Button variant="ghost" size="sm" aria-label={t("detail.breadcrumbs.close")} />
              }
            >
              <IconClose aria-hidden="true" size="xs" />
              <span>{t("detail.breadcrumbs.close")}</span>
            </DrawerClose>
            <div className="mr-4 ml-2 flex h-8 items-center">
              <Separator orientation="vertical" />
            </div>
            <DrawerTitle>{t("detail.event.breadcrumbs")}</DrawerTitle>
          </header>
          <div className="flex h-header shrink-0 items-center gap-2 border-b border-border bg-card px-6">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupInput
                ref={searchRef}
                aria-label={t("detail.breadcrumbs.searchAll")}
                placeholder={t("detail.breadcrumbs.filterPlaceholder")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                }}
              />
              <InputGroupAddon align="inline-end">
                <IconSearch aria-hidden="true" size="xs" />
              </InputGroupAddon>
            </InputGroup>
            <div className="console-issue-detail-breadcrumbs-drawer-actions flex shrink-0 items-center gap-2">
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("detail.breadcrumbs.filterAll")}
                          />
                        }
                      />
                    }
                  >
                    <span className="flex items-center gap-0.5 text-xs leading-4 font-medium">
                      <IconFilter aria-hidden="true" size="sm" />
                      {filters.length > 0 && <span>{filters.length}</span>}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t("detail.breadcrumbs.filter")}</TooltipContent>
                </Tooltip>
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
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("detail.breadcrumbs.sortAll")}
                          />
                        }
                      />
                    }
                  >
                    <IconSort aria-hidden="true" size="sm" />
                  </TooltipTrigger>
                  <TooltipContent>{t("detail.breadcrumbs.sort")}</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <DropdownMenuRadioGroup
                    value={sort}
                    onValueChange={(next: string) => {
                      if (next === "newest" || next === "oldest") onSortChange(next)
                    }}
                  >
                    <DropdownMenuRadioItem value="newest" closeOnClick>
                      {t("detail.breadcrumbs.newest")}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="oldest" closeOnClick>
                      {t("detail.breadcrumbs.oldest")}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("detail.breadcrumbs.timeAll")}
                          />
                        }
                      />
                    }
                  >
                    {timeDisplay === "absolute" ? (
                      <IconClock aria-hidden="true" size="sm" />
                    ) : (
                      <IconTimer aria-hidden="true" size="sm" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent>{t("detail.breadcrumbs.timeFormat")}</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <DropdownMenuRadioGroup
                    value={timeDisplay}
                    onValueChange={(next: string) => {
                      if (next === "relative" || next === "absolute") onTimeDisplayChange(next)
                    }}
                  >
                    <DropdownMenuRadioItem value="relative" closeOnClick>
                      {t("detail.breadcrumbs.relative")}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="absolute" closeOnClick>
                      {t("detail.breadcrumbs.absolute")}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <CopyDropdown crumbs={displayCrumbs} size="default" />
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col bg-overlay">
            <ScrollArea className="min-h-0 flex-1">
              <aside className="px-6 py-4">
                {displayCrumbs.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{t("detail.breadcrumbs.empty")}</EmptyTitle>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => {
                          setFilters([])
                          setSearch("")
                        }}
                      >
                        {t("detail.breadcrumbs.clearFilters")}
                      </Button>
                    </EmptyContent>
                  </Empty>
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
            </ScrollArea>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
