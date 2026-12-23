import { addDays, format } from "date-fns"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { IssueArchiveOptions } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/object.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

import { archiveWindowLabel, IGNORE_WINDOWS } from "./archive-labels.ts"

function parseFutureMinutes(date: string, time: string): number | undefined {
  const target = Date.parse(`${date}T${time}:00Z`)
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
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("feed.archive.durationTitle")}</DialogTitle>
          <DialogDescription>{t("feed.archive.durationDescription")}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("feed.archive.cancel")}
            </Button>
            <form.SubmitButton>{t("feed.archive.submit")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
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
      const parsed = Number(value.count)
      if (!Number.isInteger(parsed) || parsed <= 0) return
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
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {kind === "count" ? t("feed.archive.countTitle") : t("feed.archive.userCountTitle")}
          </DialogTitle>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          <form.AppField
            name="count"
            validators={{
              onDynamic: ({ value }) => {
                const parsed = Number(value)
                return Number.isInteger(parsed) && parsed > 0
                  ? undefined
                  : t("feed.archive.invalidCount")
              },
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("feed.archive.cancel")}
            </Button>
            <form.SubmitButton>{t("feed.archive.submit")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
