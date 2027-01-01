import { addDays, format, parseISO } from "date-fns"
import { Option, Schema, SchemaGetter } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { IssueArchiveOptions } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/object.ts"
import { localizedStandardSchema } from "#/shared/schema.ts"
import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"

import { archiveWindowLabel, IGNORE_WINDOWS } from "./archive-labels.ts"

const positiveCountSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.Finite, {
    decode: SchemaGetter.transform((raw: string) => {
      const parsed = Number(raw)
      return Number.isFinite(parsed) ? parsed : 0
    }),
    encode: SchemaGetter.transform((value: number) => String(value)),
  }),
  Schema.check(
    Schema.makeFilter((value: number) => (Number.isInteger(value) && value > 0 ? true : "invalid")),
  ),
)

function parseFutureMinutes(date: string, time: string): number | undefined {
  const target = parseISO(`${date}T${time}:00Z`).getTime()
  const minutes = Math.ceil((target - Date.now()) / 60_000)
  return Number.isFinite(target) && minutes > 0 ? minutes : undefined
}

export function IgnoreDurationDialog({
  onClose,
  onSelected,
}: {
  readonly onClose: () => void
  readonly onSelected: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const [defaults] = useState(() => {
    const target = addDays(new Date(), 14)
    const utc = new Date(
      target.getUTCFullYear(),
      target.getUTCMonth(),
      target.getUTCDate(),
      target.getUTCHours(),
    )
    return {
      date: format(utc, "yyyy-MM-dd"),
      time: format(utc, "HH:00"),
    }
  })

  const form = useAppForm({
    defaultValues: defaults,
    validators: {
      onDynamic: ({ value }) =>
        parseFutureMinutes(value.date, value.time) === undefined
          ? t("feed.archive.invalidFuture")
          : undefined,
    },
    onSubmit: ({ value }) => {
      const minutes = parseFutureMinutes(value.date, value.time)
      if (minutes === undefined) return
      onSelected({ ignoreDuration: minutes })
      onClose()
    },
  })

  return (
    <FormDialog
      title={t("feed.archive.durationTitle")}
      description={t("feed.archive.durationDescription")}
      form={form}
      onClose={onClose}
      cancelLabel={t("feed.archive.cancel")}
      submitLabel={t("feed.archive.submit")}
    >
      <form.AppField name="date">
        {(field) => <field.TextField label={t("feed.archive.date")} type="date" />}
      </form.AppField>
      <form.AppField name="time">
        {(field) => <field.TextField label={t("feed.archive.timeUtc")} type="time" />}
      </form.AppField>
      <form.Subscribe selector={(state) => state.errors}>
        {(errors) => {
          const message = errors.find((error): error is string => typeof error === "string")
          return message === undefined ? null : (
            <Alert variant="destructive">
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          )
        }}
      </form.Subscribe>
    </FormDialog>
  )
}

export function IgnoreCountDialog({
  kind,
  onClose,
  onSelected,
}: {
  readonly kind: "count" | "userCount"
  readonly onClose: () => void
  readonly onSelected: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const windowOptions: readonly SelectFieldOption[] = [
    { value: "none", label: t("feed.archive.noWindow") },
    ...IGNORE_WINDOWS.map((minutes) => ({
      value: String(minutes),
      label: archiveWindowLabel(t, minutes),
    })),
  ]

  const form = useAppForm({
    defaultValues: {
      count: "100",
      windowValue: "none",
    },
    onSubmit: ({ value }) => {
      const count = Schema.decodeOption(positiveCountSchema)(value.count)
      if (Option.isNone(count)) return
      const parsed = count.value
      const window = value.windowValue === "none" ? undefined : Number(value.windowValue)
      onSelected(
        kind === "count"
          ? compact({ ignoreCount: parsed, ignoreWindow: window })
          : compact({ ignoreUserCount: parsed, ignoreUserWindow: window }),
      )
      onClose()
    },
  })

  return (
    <FormDialog
      title={kind === "count" ? t("feed.archive.countTitle") : t("feed.archive.userCountTitle")}
      form={form}
      onClose={onClose}
      cancelLabel={t("feed.archive.cancel")}
      submitLabel={t("feed.archive.submit")}
    >
      <form.AppField
        name="count"
        validators={{
          onDynamic: localizedStandardSchema(positiveCountSchema, () =>
            t("feed.archive.invalidCount"),
          ),
        }}
      >
        {(field) => (
          <field.TextField
            label={
              kind === "count" ? t("feed.archive.countLabel") : t("feed.archive.userCountLabel")
            }
            type="number"
            min={1}
          />
        )}
      </form.AppField>
      <form.AppField name="windowValue">
        {(field) => (
          <field.SelectField
            label={t("feed.archive.windowLabel")}
            description={t("feed.archive.windowHelp")}
            options={windowOptions}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
