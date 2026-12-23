import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { IssuesSearch, IssuesSearchPatch } from "#/domains/issues/search/params.ts"
import { Button } from "@/components/ui/button.tsx"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover.tsx"
import { useCompositionGuard } from "@/hooks/use-composition-guard.ts"

import { AbsoluteRange } from "./AbsoluteDateRange.tsx"
import {
  filterRelativeRangeOptions,
  formatRangeTriggerLabel,
  parseRelativeRangeInput,
} from "./date-range.ts"
import { IssueFilterHeading } from "./IssueFilterHeading.tsx"

type DateRangePanel =
  | { readonly kind: "closed" }
  | { readonly kind: "relative"; readonly query: string }
  | { readonly kind: "absolute" }

export function IssueDateRange({
  search,
  onChange,
}: {
  readonly search: IssuesSearch
  readonly onChange: (value: IssuesSearchPatch) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const [panel, setPanel] = useState<DateRangePanel>({ kind: "closed" })
  const absolute = panel.kind === "absolute"
  const query = panel.kind === "relative" ? panel.query : ""
  const relativeOption = parseRelativeRangeInput(query, t)
  const selectedRange = search.range ?? "7d"
  const label = formatRangeTriggerLabel(search, i18n.language)
  const visible = filterRelativeRangeOptions(query, relativeOption, t)
  const { onCompositionEnd, isComposingEvent } = useCompositionGuard()
  const apply = (range: string) => {
    onChange({ range, start: undefined, end: undefined })
    setPanel({ kind: "closed" })
  }

  return (
    <Popover
      open={panel.kind !== "closed"}
      onOpenChange={(next) => {
        setPanel(next ? { kind: "relative", query: "" } : { kind: "closed" })
      }}
    >
      <PopoverTrigger
        data-slot="button"
        className="min-w-16 max-w-60"
        render={<Button variant="outline" size="lg" />}
      >
        <span className="truncate">{label}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </PopoverTrigger>
      <PopoverContent
        data-issue-filter="date"
        data-absolute={absolute || undefined}
        align="start"
        sideOffset={6}
        initialFocus={false}
        onKeyDown={(event) => {
          if (absolute || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
          const choices = [
            ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
              "[data-slot='issue-range-option']",
            ),
          ]
          const cur =
            document.activeElement instanceof HTMLButtonElement
              ? choices.indexOf(document.activeElement)
              : -1
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? choices.length - 1
                : (cur + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length
          event.preventDefault()
          choices[next]?.focus()
        }}
      >
        <IssueFilterHeading title={t("filters.timeRange")} />
        {absolute ? (
          <AbsoluteRange
            start={search.start}
            end={search.end}
            onBack={() => {
              setPanel({ kind: "relative", query: "" })
            }}
            onApply={(start, end) => {
              onChange({ range: "custom", start, end })
              setPanel({ kind: "closed" })
            }}
          />
        ) : (
          <>
            <div data-slot="issue-filter-search">
              <InputGroup>
                <InputGroupAddon>
                  <IconSearch aria-hidden="true" size="xs" />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label={t("range.relative")}
                  placeholder={t("range.relativePlaceholder")}
                  value={query}
                  onChange={(e) => {
                    setPanel({ kind: "relative", query: e.target.value })
                  }}
                  onCompositionEnd={onCompositionEnd}
                  onKeyDown={(e) => {
                    if (isComposingEvent(e)) return
                    if (e.key === "Enter" && relativeOption) {
                      e.preventDefault()
                      apply(relativeOption[0])
                    }
                  }}
                />
              </InputGroup>
            </div>
            <div
              role="listbox"
              aria-label={t("filters.timeRange")}
              data-slot="issue-range-options"
              className="flex flex-col"
            >
              {visible.map(([value, text]) => {
                const checked = selectedRange === value
                return (
                  <Button
                    data-slot="issue-range-option"
                    variant="ghost"
                    key={value}
                    role="option"
                    aria-selected={checked}
                    onClick={() => {
                      apply(value)
                    }}
                  >
                    <span
                      data-slot="issue-filter-check"
                      data-checked={checked}
                      aria-hidden="true"
                      className="inline-flex size-4 flex-none items-center justify-center rounded-xs text-on-vibrant-light"
                    >
                      {checked && <IconCheckmark size="xs" />}
                    </span>
                    {text}
                  </Button>
                )
              })}
            </div>
            <Button
              data-slot="issue-range-option"
              data-absolute-row="true"
              variant="ghost"
              onClick={() => {
                setPanel({ kind: "absolute" })
              }}
            >
              <span
                data-slot="issue-filter-check"
                aria-hidden="true"
                className="inline-flex size-4 flex-none items-center justify-center"
              />
              {t("range.absolute")}
              <IconChevron aria-hidden="true" direction="right" size="xs" />
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
