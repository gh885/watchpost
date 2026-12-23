import { IconChevron } from "@sentry/icons/chevron"
import { fromUnixTime, subDays } from "date-fns"
import { enUS, zhCN } from "date-fns/locale"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat } from "#/shared/format.ts"
import { Button } from "@/components/ui/button.tsx"
import { Calendar } from "@/components/ui/calendar.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"

import { toDateParts, toSeconds } from "./date-range.ts"

export function AbsoluteRange({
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
  const utcId = useId()
  const [utc, setUtc] = useState(false)
  const [range, setRange] = useState(() => {
    const now = new Date()
    const s = toDateParts(start === undefined ? subDays(now, 7) : fromUnixTime(start))
    const e = toDateParts(end === undefined ? now : fromUnixTime(end))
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
          formatMonthDropdown: (date) => dateFormat(i18n.language, { month: "long" }).format(date),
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
          <div key={field} data-slot="issue-time-field">
            <Label htmlFor={`${utcId}-${field}`} className="sr-only">
              {fieldLabel}
            </Label>
            <Input
              id={`${utcId}-${field}`}
              type="time"
              data-slot="issue-time-input"
              className="text-center"
              value={value}
              onChange={(event) => {
                setRange((prev) => ({ ...prev, [field]: event.target.value }))
              }}
            />
          </div>
        ))}
        <div
          data-slot="issue-date-utc"
          className="inline-flex items-center gap-1.5 leading-4 whitespace-nowrap text-foreground max-sm:col-span-2"
        >
          <Checkbox id={utcId} checked={utc} onCheckedChange={setUtc} />
          <Label htmlFor={utcId}>{t("range.utc")}</Label>
        </div>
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
