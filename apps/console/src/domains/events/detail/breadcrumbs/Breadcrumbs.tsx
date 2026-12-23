import { IconClock } from "@sentry/icons/clock"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconSearch } from "@sentry/icons/search"
import { IconTimer } from "@sentry/icons/timer"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { EventSection } from "#/domains/events/detail/EventSection.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

import { CopyDropdown } from "./BreadcrumbControls.tsx"
import { BreadcrumbsDrawer } from "./BreadcrumbsDrawer.tsx"
import { BreadcrumbTimeline } from "./BreadcrumbTimeline.tsx"
import type { BreadcrumbSort, BreadcrumbTimeDisplay } from "./format.ts"
import { breadcrumbsFrom, virtualBreadcrumbFrom } from "./parse.ts"

export function EventBreadcrumbs({ event }: { readonly event: StoredEvent }) {
  const { t, i18n } = useTranslation("issues")
  const [sort, setSort] = useState<BreadcrumbSort>("newest")
  const [timeDisplay, setTimeDisplay] = useState<BreadcrumbTimeDisplay>("absolute")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [focusSearch, setFocusSearch] = useState(false)
  const rawCrumbs = breadcrumbsFrom(event.raw)
  const virtual = virtualBreadcrumbFrom(event)
  const crumbs = Option.isSome(virtual) ? [...rawCrumbs, virtual.value] : rawCrumbs

  if (crumbs.length === 0) return null

  const ordered = sort === "oldest" ? crumbs : crumbs.toReversed()
  const summaryLimit = crumbs.length <= 6 ? 6 : 5
  const summary = ordered.slice(0, summaryLimit)
  const hiddenCount = crumbs.length - summary.length
  const nextTimeDisplay: BreadcrumbTimeDisplay =
    timeDisplay === "absolute" ? "relative" : "absolute"
  const timeToggleLabel =
    nextTimeDisplay === "relative"
      ? t("detail.breadcrumbs.timeToRelative")
      : t("detail.breadcrumbs.timeToAbsolute")

  return (
    <>
      <EventSection
        id="breadcrumbs"
        title={t("detail.event.breadcrumbs")}
        persistKey="breadcrumbs"
        actions={
          <>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={t("detail.breadcrumbs.openSearch")}
                    onClick={() => {
                      setFocusSearch(true)
                      setDrawerOpen(true)
                    }}
                  />
                }
              >
                <IconSearch aria-hidden="true" size="xs" />
              </TooltipTrigger>
              <TooltipContent>{t("detail.breadcrumbs.openSearch")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={timeToggleLabel}
                    onClick={() => {
                      setTimeDisplay(nextTimeDisplay)
                    }}
                  />
                }
              >
                {timeDisplay === "absolute" ? (
                  <IconClock aria-hidden="true" size="xs" />
                ) : (
                  <IconTimer aria-hidden="true" size="xs" />
                )}
              </TooltipTrigger>
              <TooltipContent>{timeToggleLabel}</TooltipContent>
            </Tooltip>
            <CopyDropdown crumbs={crumbs} size="sm" />
          </>
        }
      >
        <div>
          <BreadcrumbTimeline
            crumbs={summary}
            locale={i18n.language}
            timeDisplay={timeDisplay}
            fullyExpanded={false}
            continueLine
          />
          <div className="console-issue-detail-breadcrumbs-view-all">
            <IconEllipsis
              className="console-issue-detail-breadcrumbs-view-all-icon"
              aria-hidden="true"
            />
            <div>
              <Button
                size="default"
                variant="outline"
                onClick={() => {
                  setFocusSearch(false)
                  setDrawerOpen(true)
                }}
              >
                {hiddenCount > 0
                  ? t("detail.breadcrumbs.viewMore", { count: hiddenCount })
                  : t("detail.breadcrumbs.expand")}
              </Button>
            </div>
          </div>
        </div>
      </EventSection>
      {drawerOpen && (
        <BreadcrumbsDrawer
          open
          onOpenChange={(open) => {
            setDrawerOpen(open)
            if (!open) setFocusSearch(false)
          }}
          focusSearch={focusSearch}
          crumbs={crumbs}
          locale={i18n.language}
          sort={sort}
          onSortChange={setSort}
          timeDisplay={timeDisplay}
          onTimeDisplayChange={setTimeDisplay}
        />
      )}
    </>
  )
}
