import { IconChevron } from "@sentry/icons/chevron"
import { IconExpand } from "@sentry/icons/expand"
import { Link } from "@tanstack/react-router"
import type { EventId, ProjectId } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useStuck } from "#/shared/lib/stuck.ts"
import { Button, ToggleGroup, ToggleGroupItem } from "@/index.ts"

const STICKY_TOP = 49

export type IssueEventMode = "first" | "latest" | "recommended"
export type IssueEventView = "event" | "events"

export function IssueEventTabs({
  first,
  latest,
  previous,
  next,
  selected,
  mode,
  view,
  projectId,
  copyAs,
  onSelect,
  onModeChange,
  onViewChange,
}: {
  readonly first: EventId | undefined
  readonly latest: EventId | undefined
  readonly previous: EventId | undefined
  readonly next: EventId | undefined
  readonly selected: EventId | undefined
  readonly mode: IssueEventMode
  readonly view: IssueEventView
  readonly projectId: ProjectId
  readonly copyAs: ReactNode
  readonly onSelect: (eventId: EventId) => void
  readonly onModeChange: (mode: IssueEventMode) => void
  readonly onViewChange: (view: IssueEventView) => void
}) {
  const { t } = useTranslation("issues")
  const { ref: tabsRef, stuck } = useStuck(STICKY_TOP)
  const demoTabs = [
    { id: "events", label: t("detail.tabs.events"), count: 6, active: true },
    { id: "autofix", label: t("detail.tabs.autofix"), count: undefined, active: false },
    { id: "replays", label: t("detail.tabs.replays"), count: 0, active: false },
    { id: "attachments", label: t("detail.tabs.attachments"), count: 0, active: false },
    { id: "feedback", label: t("detail.tabs.feedback"), count: 0, active: false },
  ] as const

  return (
    <div
      ref={tabsRef}
      data-stuck={stuck}
      className="console-issue-detail-tabs sticky top-header z-2 -mx-4 flex min-h-10.5 min-w-0 items-center justify-between gap-2 bg-surface px-4 pt-1.5 pb-1"
    >
      <span data-slot="sticky-backdrop" aria-hidden="true" />
      <div className="flex items-center gap-1">
        {demoTabs.map(({ id, label, count, active }) => (
          <span
            key={id}
            className="flex h-8 items-center gap-1.5 rounded-md px-3 py-2 leading-4 whitespace-nowrap text-muted-foreground data-[active=true]:bg-selected data-[active=true]:text-accent-foreground"
            data-active={active}
          >
            {label}
            {count !== undefined && (
              <span className="rounded-sm bg-neutral-muted px-1 py-px text-xs leading-4">
                {count}
              </span>
            )}
          </span>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {view === "events" ? (
          <>
            <Button variant="ghost" size="sm" render={<Link to="/events" search={{ projectId }} />}>
              <IconExpand aria-hidden="true" className="size-3.5" />
              <span>{t("detail.tabs.openInExplore")}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onViewChange("event")
              }}
            >
              {t("detail.tabs.close")}
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center">
              {(
                [
                  ["left", t("detail.navigation.previous"), previous],
                  ["right", t("detail.navigation.next"), next],
                ] as const
              ).map(([direction, label, target]) => (
                <Button
                  key={direction}
                  size="icon-xs"
                  variant="ghost"
                  aria-label={label}
                  disabled={target === undefined || target === selected}
                  onClick={() => {
                    if (target !== undefined) onSelect(target)
                  }}
                >
                  <IconChevron direction={direction} aria-hidden="true" size="xs" />
                </Button>
              ))}
            </div>
            <ToggleGroup
              value={[mode]}
              onValueChange={([selectedMode]) => {
                if (
                  selectedMode === "first" ||
                  selectedMode === "latest" ||
                  selectedMode === "recommended"
                )
                  onModeChange(selectedMode)
              }}
            >
              <ToggleGroupItem value="first" disabled={first === undefined}>
                {t("detail.tabs.first")}
              </ToggleGroupItem>
              <ToggleGroupItem value="latest" disabled={latest === undefined}>
                {t("detail.tabs.latest")}
              </ToggleGroupItem>
              <ToggleGroupItem value="recommended">{t("detail.tabs.recommended")}</ToggleGroupItem>
            </ToggleGroup>
            <button
              type="button"
              className="flex h-7 cursor-pointer items-center gap-1 rounded-sm border-0 bg-embossed-neutral px-2 py-1.5 text-caption leading-4 font-medium whitespace-nowrap text-embossed-neutral-content shadow-embossed"
              onClick={() => {
                onViewChange("events")
              }}
            >
              {t("detail.tabs.viewMore")}
            </button>
            {copyAs}
          </>
        )}
      </div>
    </div>
  )
}
