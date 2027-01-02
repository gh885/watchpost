import { IconChevron } from "@sentry/icons/chevron"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ISSUES_SEARCH_DEFAULTS, type IssuesSearchPatch } from "#/domains/issues/search/params.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox.tsx"
import { useCompositionGuard } from "@/hooks/use-composition-guard.ts"

import { AbsoluteRange } from "./AbsoluteDateRange.tsx"
import {
  filterRelativeRangeOptions,
  formatRangeTriggerLabel,
  parseRelativeRangeInput,
  type IssueDateRangeSearch,
} from "./date-range.ts"
import { IssueFilterHeading } from "./IssueFilterHeading.tsx"

type DateRangePanel =
  | { readonly kind: "closed" }
  | { readonly kind: "relative"; readonly query: string }
  | { readonly kind: "absolute" }

type RangeChoice = {
  readonly value: string
  readonly label: string
}

export function IssueDateRange({
  search,
  onChange,
}: {
  readonly search: IssueDateRangeSearch
  readonly onChange: (value: IssuesSearchPatch) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const [panel, setPanel] = useState<DateRangePanel>({ kind: "closed" })
  const absolute = panel.kind === "absolute"
  const query = panel.kind === "relative" ? panel.query : ""
  const relativeOption = parseRelativeRangeInput(query, t)
  const selectedRange = search.range ?? ISSUES_SEARCH_DEFAULTS.range
  const label = formatRangeTriggerLabel(search, i18n.language)
  const items: readonly RangeChoice[] = filterRelativeRangeOptions(query, relativeOption, t).map(
    ([value, text]) => ({ value, label: text }),
  )
  const selectedItem = items.find((item) => item.value === selectedRange) ?? null
  const { onCompositionEnd, isComposingEvent } = useCompositionGuard()
  const apply = (range: string) => {
    onChange({ range, start: undefined, end: undefined })
    setPanel({ kind: "closed" })
  }

  return (
    <Combobox
      open={panel.kind !== "closed"}
      onOpenChange={(next) => {
        setPanel(next ? { kind: "relative", query: "" } : { kind: "closed" })
      }}
      items={items}
      value={selectedItem}
      inputValue={query}
      onInputValueChange={(nextQuery) => {
        if (panel.kind === "relative") setPanel({ kind: "relative", query: nextQuery })
      }}
      onValueChange={(choice) => {
        if (choice !== null) apply(choice.value)
      }}
      itemToStringLabel={(item) => item.label}
      itemToStringValue={(item) => item.value}
      isItemEqualToValue={(item, current) => item.value === current.value}
      filter={null}
      autoHighlight={query !== ""}
    >
      <ComboboxTrigger
        data-slot="button"
        className="min-w-16 max-w-60"
        render={<Button variant="outline" size="lg" />}
      >
        <span className="truncate">{label}</span>
      </ComboboxTrigger>
      <ComboboxContent
        data-issue-filter="date"
        data-absolute={absolute || undefined}
        align="start"
        sideOffset={6}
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
            <ComboboxInput
              aria-label={t("range.relative")}
              placeholder={t("range.relativePlaceholder")}
              showTrigger={false}
              onCompositionEnd={onCompositionEnd}
              onKeyDown={(e) => {
                if (isComposingEvent(e)) return
                if (e.key === "Enter" && relativeOption) {
                  e.preventDefault()
                  apply(relativeOption[0])
                }
              }}
            />
            <ComboboxList aria-label={t("filters.timeRange")}>
              <ComboboxCollection>
                {(item: RangeChoice) => (
                  <ComboboxItem key={item.value} value={item}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxList>
            <div className="p-1 pt-0">
              <Button
                data-slot="issue-range-option"
                data-absolute-row="true"
                variant="ghost"
                onClick={() => {
                  setPanel({ kind: "absolute" })
                }}
              >
                {t("range.absolute")}
                <IconChevron aria-hidden="true" direction="right" size="xs" />
              </Button>
            </div>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
