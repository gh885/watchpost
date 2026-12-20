import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import { enUS, zhCN } from "date-fns/locale"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type { IssuesSearch, IssuesSearchPatch } from "#/domains/issues/search/params.ts"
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

const pad = (value: number) => `${value}`.padStart(2, "0")
const toDateParts = (seconds: number, utc: boolean) => {
  const date = new Date(seconds * 1000)
  return {
    date: utc
      ? new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      : new Date(date.getFullYear(), date.getMonth(), date.getDate()),
    time: `${pad(utc ? date.getUTCHours() : date.getHours())}:${pad(utc ? date.getUTCMinutes() : date.getMinutes())}`,
  }
}
const toSeconds = (date: Date, time: string, utc: boolean) => {
  const [hours = 0, minutes = 0] = time
    .split(":")
    .map((part) => (Number.isFinite(Number(part)) ? Number(part) : 0))
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  return (
    (utc
      ? Date.UTC(year, month, day, hours, minutes)
      : new Date(year, month, day, hours, minutes).getTime()) / 1000
  )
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
  const absolute = panel.kind === "absolute"
  const query = panel.kind === "relative" ? panel.query : ""
  const options = [
    ["1h", t("range.lastHour")],
    ["24h", t("range.last24Hours")],
    ["7d", t("range.last7Days")],
    ["14d", t("range.last14Days")],
    ["30d", t("range.last30Days")],
  ] as const
  const relative = query.trim().toLowerCase()
  const match = /^([1-9]\d{0,2})([hdw])$/.exec(relative)
  const relativeOption =
    match &&
    ([
      relative,
      match[2] === "h"
        ? t("range.lastHours", { count: Number(match[1]) })
        : match[2] === "d"
          ? t("range.lastDays", { count: Number(match[1]) })
          : t("range.lastWeeks", { count: Number(match[1]) }),
    ] as const)
  const selectedRange = search.range ?? "7d"
  const fmt = dateFormat(i18n.language, { month: "short", day: "numeric", timeZone: "UTC" })
  const label =
    search.range === "custom" && search.start !== undefined && search.end !== undefined
      ? `${fmt.format(new Date(search.start * 1000))} – ${fmt.format(new Date(search.end * 1000))}`
      : selectedRange.toUpperCase()
  const visible = [
    ...(relativeOption ? [relativeOption] : []),
    ...options.filter(
      ([value, text]) =>
        query === "" || text.toLowerCase().includes(relative) || value === relative,
    ),
  ]
  const lastCompositionEndAt = useRef<number | null>(null)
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
                  onCompositionEnd={(e) => {
                    lastCompositionEndAt.current = e.timeStamp
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (
                      e.key === "Enter" &&
                      lastCompositionEndAt.current !== null &&
                      Math.abs(e.timeStamp - lastCompositionEndAt.current) < 50
                    ) {
                      return
                    }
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
  const [range, setRange] = useState(() => {
    const now = Math.floor(Date.now() / 1000)
    const s = toDateParts(start ?? now - 7 * 86400, false)
    const e = toDateParts(end ?? now, false)
    return { startDate: s.date, endDate: e.date, startTime: s.time, endTime: e.time }
  })
  const startEpoch = toSeconds(range.startDate, range.startTime, utc)
  const endEpoch = toSeconds(range.endDate, range.endTime, utc)
  const valid = Number.isFinite(startEpoch) && Number.isFinite(endEpoch) && endEpoch > startEpoch
  return (
    <div data-slot="issue-absolute-range" className="flex flex-col gap-2 px-1 pb-1">
      <Calendar
        mode="range"
        numberOfMonths={1}
        captionLayout="dropdown"
        hideWeekdays
        locale={i18n.language.startsWith("zh") ? zhCN : enUS}
        formatters={{
          formatMonthDropdown: (date) => date.toLocaleString(i18n.language, { month: "long" }),
        }}
        defaultMonth={range.startDate}
        selected={{ from: range.startDate, to: range.endDate }}
        onSelect={(next) => {
          setRange((prev) => ({
            ...prev,
            startDate: next?.from ?? prev.startDate,
            endDate: next?.to ?? prev.endDate,
          }))
        }}
      />
      <div data-slot="issue-date-times" className="grid items-center gap-2">
        {(
          [
            { label: t("range.start"), field: "startTime", value: range.startTime },
            { label: t("range.end"), field: "endTime", value: range.endTime },
          ] as const
        ).map(({ label: fieldLabel, field, value }) => (
          <label key={field} data-slot="issue-time-field">
            <span className="sr-only">{fieldLabel}</span>
            <input
              type="time"
              data-slot="issue-time-input"
              className="h-7 w-full rounded-sm border bg-debossed-neutral px-2 text-center text-sm text-foreground shadow-debossed focus-visible:border-ring focus-visible:outline-none"
              value={value}
              onChange={(event) => {
                setRange((prev) => ({ ...prev, [field]: event.target.value }))
              }}
            />
          </label>
        ))}
        <label
          data-slot="issue-date-utc"
          className="inline-flex items-center gap-1.5 leading-4 whitespace-nowrap text-foreground max-sm:col-span-2"
        >
          <Checkbox checked={utc} onCheckedChange={setUtc} />
          <span>{t("range.utc")}</span>
        </label>
      </div>
      <div data-slot="issue-date-footer" className="flex items-center justify-end gap-2">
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
