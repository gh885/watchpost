import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import { enUS, zhCN } from "date-fns/locale"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat } from "#/shared/lib/intl.ts"
import {
  Button,
  Calendar,
  Checkbox,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/index.ts"

import { IssueFilterHeading } from "./IssueFilterHeading.tsx"
import type { IssuesSearch, IssuesSearchPatch } from "./search.ts"

function pad(value: number): string {
  return `${value}`.padStart(2, "0")
}

function toTimeValue(seconds: number, utc: boolean): string {
  const date = new Date(seconds * 1000)
  return `${pad(utc ? date.getUTCHours() : date.getHours())}:${pad(utc ? date.getUTCMinutes() : date.getMinutes())}`
}

function toDateValue(seconds: number, utc: boolean): Date {
  const date = new Date(seconds * 1000)
  return utc
    ? new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    : new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function toSeconds(date: Date, time: string, utc: boolean): number {
  const [hours, minutes] = time.split(":").map((part) => Number(part))
  const safeHours = Number.isFinite(hours) ? hours : 0
  const safeMinutes = Number.isFinite(minutes) ? minutes : 0
  return utc
    ? Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), safeHours, safeMinutes) / 1000
    : new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        safeHours,
        safeMinutes,
      ).getTime() / 1000
}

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
  const open = panel.kind !== "closed"
  const absolute = panel.kind === "absolute"
  const query = panel.kind === "relative" ? panel.query : ""
  const options = [
    { value: "1h", label: t("range.lastHour") },
    { value: "24h", label: t("range.last24Hours") },
    { value: "7d", label: t("range.last7Days") },
    { value: "14d", label: t("range.last14Days") },
    { value: "30d", label: t("range.last30Days") },
  ]
  const relative = query.trim().toLowerCase()
  const relativeMatch = /^([1-9]\d{0,2})([hdw])$/.exec(relative)
  const relativeOption =
    relativeMatch === null
      ? undefined
      : {
          value: relative,
          label:
            relativeMatch[2] === "h"
              ? t("range.lastHours", { count: Number(relativeMatch[1]) })
              : relativeMatch[2] === "d"
                ? t("range.lastDays", { count: Number(relativeMatch[1]) })
                : t("range.lastWeeks", { count: Number(relativeMatch[1]) }),
        }
  const selectedRange = search.range ?? "7d"
  const dateFormatter = dateFormat(i18n.language, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
  const label =
    search.range === "custom" && search.start !== undefined && search.end !== undefined
      ? `${dateFormatter.format(new Date(search.start * 1000))} – ${dateFormatter.format(new Date(search.end * 1000))}`
      : selectedRange.toUpperCase()
  const visible = [
    ...(relativeOption === undefined ? [] : [relativeOption]),
    ...options.filter(
      (option) =>
        query === "" || option.label.toLowerCase().includes(relative) || option.value === relative,
    ),
  ]
  function apply(range: string) {
    onChange({ range, start: undefined, end: undefined })
    setPanel({ kind: "closed" })
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setPanel(next ? { kind: "relative", query: "" } : { kind: "closed" })
      }}
    >
      <PopoverTrigger
        data-slot="button"
        className="console-range-filter"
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
          const activeElement = document.activeElement
          const current =
            activeElement instanceof HTMLButtonElement ? choices.indexOf(activeElement) : -1
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? choices.length - 1
                : event.key === "ArrowDown"
                  ? (current + 1) % choices.length
                  : (current - 1 + choices.length) % choices.length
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
                  onChange={(event) => {
                    setPanel({ kind: "relative", query: event.target.value })
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && relativeOption !== undefined) {
                      event.preventDefault()
                      apply(relativeOption.value)
                    }
                  }}
                />
              </InputGroup>
            </div>
            <div role="listbox" aria-label={t("filters.timeRange")} data-slot="issue-range-options">
              {visible.map((option) => {
                const checked = selectedRange === option.value
                return (
                  <Button
                    data-slot="issue-range-option"
                    variant="ghost"
                    key={option.value}
                    role="option"
                    aria-selected={checked}
                    onClick={() => {
                      apply(option.value)
                    }}
                  >
                    <span data-slot="issue-filter-check" data-checked={checked} aria-hidden="true">
                      {checked ? <IconCheckmark size="xs" /> : null}
                    </span>
                    {option.label}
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
              <span data-slot="issue-filter-check" aria-hidden="true" />
              {t("range.absolute")}
              <IconChevron aria-hidden="true" direction="right" size="xs" />
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

function AbsoluteRange({
  start,
  end,
  onBack,
  onApply,
}: {
  readonly start: number | undefined
  readonly end: number | undefined
  readonly onBack: () => void
  readonly onApply: (start: number, end: number) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const [utc, setUtc] = useState(false)
  const [fallbackEnd] = useState(() => Math.floor(Date.now() / 1000))
  const [startDate, setStartDate] = useState(() =>
    toDateValue(start ?? fallbackEnd - 7 * 86400, utc),
  )
  const [endDate, setEndDate] = useState(() => toDateValue(end ?? fallbackEnd, utc))
  const [startTime, setStartTime] = useState(() =>
    toTimeValue(start ?? fallbackEnd - 7 * 86400, utc),
  )
  const [endTime, setEndTime] = useState(() => toTimeValue(end ?? fallbackEnd, utc))
  const startEpoch = toSeconds(startDate, startTime, utc)
  const endEpoch = toSeconds(endDate, endTime, utc)
  const valid = Number.isFinite(startEpoch) && Number.isFinite(endEpoch) && endEpoch > startEpoch
  return (
    <div data-slot="issue-absolute-range">
      <Calendar
        mode="range"
        numberOfMonths={1}
        captionLayout="dropdown"
        hideWeekdays
        locale={i18n.language.startsWith("zh") ? zhCN : enUS}
        formatters={{
          formatMonthDropdown: (date) => date.toLocaleString(i18n.language, { month: "long" }),
        }}
        defaultMonth={startDate}
        selected={{ from: startDate, to: endDate }}
        onSelect={(range) => {
          if (range?.from) setStartDate(range.from)
          if (range?.to) setEndDate(range.to)
        }}
      />
      <div data-slot="issue-date-times">
        <label data-slot="issue-time-field">
          <span className="sr-only">{t("range.start")}</span>
          <input
            type="time"
            data-slot="issue-time-input"
            value={startTime}
            onChange={(event) => {
              setStartTime(event.target.value)
            }}
          />
        </label>
        <label data-slot="issue-time-field">
          <span className="sr-only">{t("range.end")}</span>
          <input
            type="time"
            data-slot="issue-time-input"
            value={endTime}
            onChange={(event) => {
              setEndTime(event.target.value)
            }}
          />
        </label>
        <label data-slot="issue-date-utc">
          <Checkbox
            checked={utc}
            onCheckedChange={(checked) => {
              setUtc(checked)
            }}
          />
          <span>{t("range.utc")}</span>
        </label>
      </div>
      <div data-slot="issue-date-footer">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <IconChevron aria-hidden="true" direction="left" size="xs" />
          {t("range.back")}
        </Button>
        <Button
          size="sm"
          disabled={!valid}
          onClick={() => {
            if (valid) onApply(startEpoch, endEpoch)
          }}
        >
          {t("range.apply")}
        </Button>
      </div>
    </div>
  )
}
