import { IconChevron } from "@sentry/icons/chevron"
import { IconExpand } from "@sentry/icons/expand"
import { Link } from "@tanstack/react-router"
import type { EventId, ProjectId } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useStuck } from "#/shared/stuck.ts"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group.tsx"

const STICKY_TOP = 49

export type IssueEventMode = "first" | "latest" | "recommended"
export type IssueEventView = "event" | "events" | "attachments" | "feedback"

export function IssueEventTabs({
  first,
  latest,
  previous,
  next,
  selected,
  mode,
  view,
  projectId,
  eventCount,
  attachmentCount,
  feedbackCount,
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
  readonly eventCount: number
  readonly attachmentCount: number
  readonly feedbackCount: number
  readonly copyAs: ReactNode
  readonly onSelect: (eventId: EventId) => void
  readonly onModeChange: (mode: IssueEventMode) => void
  readonly onViewChange: (view: IssueEventView) => void
}) {
  const { t } = useTranslation("issues")
  const { ref: tabsRef, stuck } = useStuck(STICKY_TOP)
  const activeTab = view === "attachments" || view === "feedback" ? view : "events"
  const tabs: readonly {
    readonly id: "events" | "attachments" | "feedback"
    readonly label: string
    readonly count: number
    readonly target: IssueEventView
  }[] = [
    {
      id: "events",
      label: t("detail.tabs.events"),
      count: eventCount,
      target: "event",
    },
    {
      id: "attachments",
      label: t("detail.tabs.attachments"),
      count: attachmentCount,
      target: "attachments",
    },
    {
      id: "feedback",
      label: t("detail.tabs.feedback"),
      count: feedbackCount,
      target: "feedback",
    },
  ]

  return (
    <div
      ref={tabsRef}
      data-stuck={stuck}
      className="console-issue-detail-tabs sticky top-header z-2 -mx-4 flex min-h-10.5 min-w-0 items-center justify-between gap-2 bg-surface px-4 pt-1.5 pb-1"
    >
      <span data-slot="sticky-backdrop" aria-hidden="true" />
      <Tabs
        value={activeTab}
        onValueChange={(value: string) => {
          const matched = tabs.find((item) => item.id === value)
          if (matched !== undefined) onViewChange(matched.target)
        }}
      >
        <TabsList variant="line">
          {tabs.map(({ id, label, count }) => (
            <TabsTrigger key={id} value={id}>
              {label}
              <Badge variant="secondary" className="text-xs">
                {count}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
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
        ) : view === "event" ? (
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
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-caption"
              onClick={() => {
                onViewChange("events")
              }}
            >
              {t("detail.tabs.viewMore")}
            </Button>
            {copyAs}
          </>
        ) : null}
      </div>
    </div>
  )
}
