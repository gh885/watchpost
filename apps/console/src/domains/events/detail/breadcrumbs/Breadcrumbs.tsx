import { IconClock } from "@sentry/icons/clock"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconSearch } from "@sentry/icons/search"
import { IconTimer } from "@sentry/icons/timer"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { breadcrumbsFrom, virtualBreadcrumbFrom } from "#/domains/events/detail/event-view.ts"
import { EventSection } from "#/domains/events/detail/EventSection.tsx"
import { Button } from "@/index.ts"

import { CopyDropdown } from "./BreadcrumbControls.tsx"
import { BreadcrumbsDrawer } from "./BreadcrumbsDrawer.tsx"
import { BreadcrumbTimeline } from "./BreadcrumbTimeline.tsx"
import type { BreadcrumbSort, BreadcrumbTimeDisplay } from "./format.ts"

export function EventBreadcrumbs({ event }: { readonly event: StoredEvent }) {
  const { t, i18n } = useTranslation("issues")
  const [sort, setSort] = useState<BreadcrumbSort>("newest")
  const [timeDisplay, setTimeDisplay] = useState<BreadcrumbTimeDisplay>("absolute")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [focusSearch, setFocusSearch] = useState(false)
  const crumbs = useMemo(() => {
    const raw = breadcrumbsFrom(event.raw)
    const virtual = virtualBreadcrumbFrom(event)
    return Option.isSome(virtual) ? [...raw, virtual.value] : raw
  }, [event])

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
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("detail.breadcrumbs.openSearch")}
              onClick={() => {
                setFocusSearch(true)
                setDrawerOpen(true)
              }}
            >
              <IconSearch aria-hidden="true" size="xs" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={timeToggleLabel}
              title={timeToggleLabel}
              onClick={() => {
                setTimeDisplay(nextTimeDisplay)
              }}
            >
              {timeDisplay === "absolute" ? (
                <IconClock aria-hidden="true" size="xs" />
              ) : (
                <IconTimer aria-hidden="true" size="xs" />
              )}
            </Button>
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
