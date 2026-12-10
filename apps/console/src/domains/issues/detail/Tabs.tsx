import { IconChevron } from "@sentry/icons/chevron"
import { useRef } from "react"
import { useTranslation } from "react-i18next"

import { Button, ToggleGroup, ToggleGroupItem } from "@/index.ts"
import { useStuck } from "#/domains/issues/detail/stuck.ts"

const STICKY_TOP = 49

export type IssueEventMode = "first" | "latest" | "recommended"

export function IssueEventTabs({
  first,
  latest,
  previous,
  next,
  selected,
  mode,
  onSelect,
  onModeChange,
}: {
  readonly first: string | undefined
  readonly latest: string | undefined
  readonly previous: string | undefined
  readonly next: string | undefined
  readonly selected: string | undefined
  readonly mode: IssueEventMode
  readonly onSelect: (eventId: string) => void
  readonly onModeChange: (mode: IssueEventMode) => void
}) {
  const { t } = useTranslation("issues")
  const demoTabs = [
    { id: "events", label: t("detail.tabs.events"), count: 6, active: true },
    { id: "autofix", label: t("detail.tabs.autofix"), count: undefined, active: false },
    { id: "replays", label: t("detail.tabs.replays"), count: 0, active: false },
    { id: "attachments", label: t("detail.tabs.attachments"), count: 0, active: false },
    { id: "feedback", label: t("detail.tabs.feedback"), count: 0, active: false },
  ] as const
  const tabsRef = useRef<HTMLDivElement | null>(null)
  const stuck = useStuck(tabsRef, STICKY_TOP)
  return (
    <div ref={tabsRef} data-stuck={stuck} className="console-issue-detail-tabs">
      <div className="console-issue-detail-tab-list">
        {demoTabs.map((tab) => (
          <span key={tab.id} className="console-issue-detail-tab" data-active={tab.active}>
            {tab.label}
            {tab.count === undefined ? null : (
              <span className="console-issue-detail-tab-count">{tab.count}</span>
            )}
          </span>
        ))}
      </div>
      <div className="console-issue-detail-tab-actions">
        <div className="console-issue-detail-tab-steps">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("detail.navigation.previous")}
            disabled={previous === undefined || previous === selected}
            onClick={() => {
              if (previous !== undefined) onSelect(previous)
            }}
          >
            <IconChevron direction="left" aria-hidden="true" size="xs" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("detail.navigation.next")}
            disabled={next === undefined || next === selected}
            onClick={() => {
              if (next !== undefined) onSelect(next)
            }}
          >
            <IconChevron direction="right" aria-hidden="true" size="xs" />
          </Button>
        </div>
        <ToggleGroup
          value={[mode]}
          onValueChange={(value) => {
            const [selectedMode] = value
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
        <span className="console-issue-detail-tab-button">{t("detail.tabs.viewMore")}</span>
        <span className="console-issue-detail-tab-button">
          {t("detail.tabs.copyAs")}
          <IconChevron direction="down" aria-hidden="true" size="xs" />
        </span>
      </div>
    </div>
  )
}
