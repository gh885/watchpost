import { IconChevron } from "@sentry/icons/chevron"
import type { Issue } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat } from "#/shared/lib/intl.ts"
import {
  Alert,
  AlertDescription,
  AppForm,
  Button,
  ButtonGroup,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  useAppForm,
  type SelectFieldOption,
} from "@/index.ts"

import type { IssueArchiveOptions } from "./queries.ts"

const IGNORE_DURATIONS = [30, 120, 360, 1440, 10080] as const
const IGNORE_COUNTS = [1, 10, 100, 1000, 10000, 100000] as const
const IGNORE_WINDOWS = [60, 1440, 10080] as const

type DialogState = "none" | "duration" | "count" | "userCount"

function useDurationLabel() {
  const { t } = useTranslation("issues")
  return (minutes: number) => {
    if (minutes % 1440 === 0) return t("feed.archive.days", { count: minutes / 1440 })
    if (minutes % 60 === 0) return t("feed.archive.hours", { count: minutes / 60 })
    return t("feed.archive.minutes", { count: minutes })
  }
}

const parseFutureMinutes = (date: string, time: string) => {
  const target = Date.parse(`${date}T${time}:00Z`)
  const minutes = Math.ceil((target - Date.now()) / 60_000)
  return Number.isFinite(target) && minutes > 0 ? minutes : undefined
}

function IgnoreDurationDialog({
  onClose,
  onSelected,
}: {
  readonly onClose: () => void
  readonly onSelected: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const [defaults] = useState(() => {
    const date = new Date(Date.now() + 14 * 86_400_000)
    return {
      date: date.toISOString().slice(0, 10),
      time: `${String(date.getUTCHours()).padStart(2, "0")}:00`,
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

function IgnoreCountDialog({
  kind,
  onClose,
  onSelected,
}: {
  readonly kind: "count" | "userCount"
  readonly onClose: () => void
  readonly onSelected: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const windowOptions = useMemo<readonly SelectFieldOption[]>(() => {
    const windowOptionLabel = (minutes: number) => {
      if (minutes === 60) return t("feed.archive.perHour")
      if (minutes === 1440) return t("feed.archive.perDay")
      return t("feed.archive.perWeek")
    }
    return [
      { value: "none", label: t("feed.archive.noWindow") },
      ...IGNORE_WINDOWS.map((minutes) => ({
        value: String(minutes),
        label: windowOptionLabel(minutes),
      })),
    ]
  }, [t])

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
          ? { ignoreCount: parsed, ...(window === undefined ? {} : { ignoreWindow: window }) }
          : {
              ignoreUserCount: parsed,
              ...(window === undefined ? {} : { ignoreUserWindow: window }),
            },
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

function DurationSubmenu({
  onArchive,
  onCustom,
}: {
  readonly onArchive: (options: IssueArchiveOptions) => void
  readonly onCustom: () => void
}) {
  const { t } = useTranslation("issues")
  const durationLabel = useDurationLabel()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{t("feed.archive.for")}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {IGNORE_DURATIONS.map((minutes) => (
          <DropdownMenuItem
            key={minutes}
            onClick={() => {
              onArchive({ ignoreDuration: minutes })
            }}
          >
            {durationLabel(minutes)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCustom}>{t("feed.archive.custom")}</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function CountSubmenu({
  kind,
  onArchive,
  onCustom,
}: {
  readonly kind: "count" | "userCount"
  readonly onArchive: (options: IssueArchiveOptions) => void
  readonly onCustom: () => void
}) {
  const { t } = useTranslation("issues")
  const countLabel = (count: number) =>
    kind === "count"
      ? count === 1
        ? t("feed.archive.oneTime")
        : t("feed.archive.times", { count })
      : count === 1
        ? t("feed.archive.oneUser")
        : t("feed.archive.users", { count })
  const windowLabel = (minutes: number) => {
    if (minutes === 60) return t("feed.archive.perHour")
    if (minutes === 1440) return t("feed.archive.perDay")
    return t("feed.archive.perWeek")
  }
  const apply = (count: number, window?: number) => {
    onArchive(
      kind === "count"
        ? { ignoreCount: count, ...(window === undefined ? {} : { ignoreWindow: window }) }
        : {
            ignoreUserCount: count,
            ...(window === undefined ? {} : { ignoreUserWindow: window }),
          },
    )
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {kind === "count" ? t("feed.archive.untilOccurs") : t("feed.archive.untilAffects")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {IGNORE_COUNTS.map((count) => (
          <DropdownMenuSub key={count}>
            <DropdownMenuSubTrigger>{countLabel(count)}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem
                onClick={() => {
                  apply(count)
                }}
              >
                {t("feed.archive.fromNow")}
              </DropdownMenuItem>
              {IGNORE_WINDOWS.map((minutes) => (
                <DropdownMenuItem
                  key={minutes}
                  onClick={() => {
                    apply(count, minutes)
                  }}
                >
                  {windowLabel(minutes)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCustom}>{t("feed.archive.custom")}</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function IssueArchiveMenu({
  variant = "secondary",
  size = "default",
  disabled,
  onArchive,
}: {
  readonly variant?: "default" | "secondary" | "outline"
  readonly size?: "xs" | "default"
  readonly disabled?: boolean
  readonly onArchive: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const [dialog, setDialog] = useState<DialogState>("none")
  const closeDialog = () => {
    setDialog("none")
  }
  const select = (options: IssueArchiveOptions) => {
    onArchive(options)
  }
  return (
    <>
      <ButtonGroup>
        <Button
          variant={variant}
          size={size}
          disabled={disabled}
          onClick={() => {
            select({})
          }}
        >
          {t("detail.actions.archive")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-slot="button"
            render={
              <Button
                variant={variant}
                size={size === "xs" ? "icon-xs" : "icon"}
                disabled={disabled}
                aria-label={t("feed.archiveOptions")}
              />
            }
          >
            <IconChevron aria-hidden="true" direction="down" size="xs" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("detail.actions.archive")}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                select({})
              }}
            >
              {t("feed.forever")}
            </DropdownMenuItem>
            <DurationSubmenu
              onArchive={select}
              onCustom={() => {
                setDialog("duration")
              }}
            />
            <CountSubmenu
              kind="count"
              onArchive={select}
              onCustom={() => {
                setDialog("count")
              }}
            />
            <CountSubmenu
              kind="userCount"
              onArchive={select}
              onCustom={() => {
                setDialog("userCount")
              }}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
      {dialog === "duration" && <IgnoreDurationDialog onClose={closeDialog} onSelected={select} />}
      {(dialog === "count" || dialog === "userCount") && (
        <IgnoreCountDialog kind={dialog} onClose={closeDialog} onSelected={select} />
      )}
    </>
  )
}

export function IssueArchiveDetails({ issue }: { readonly issue: Issue }) {
  const { t, i18n } = useTranslation("issues")
  const durationLabel = useDurationLabel()
  const until = Option.getOrUndefined(issue.ignore_until)
  const count = Option.getOrUndefined(issue.ignore_count)
  const window = Option.getOrUndefined(issue.ignore_window)
  const userCount = Option.getOrUndefined(issue.ignore_user_count)
  const userWindow = Option.getOrUndefined(issue.ignore_user_window)
  if (until !== undefined) {
    const date = dateFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(until * 1000))
    return <span>{t("detail.archive.untilDate", { date })}</span>
  }
  if (count !== undefined) {
    return (
      <span>
        {window === undefined
          ? t("detail.archive.untilOccurrences", { count })
          : t("detail.archive.untilOccurrencesWindow", {
              count,
              window: durationLabel(window),
            })}
      </span>
    )
  }
  if (userCount !== undefined) {
    return (
      <span>
        {userWindow === undefined
          ? t("detail.archive.untilUsers", { count: userCount })
          : t("detail.archive.untilUsersWindow", {
              count: userCount,
              window: durationLabel(userWindow),
            })}
      </span>
    )
  }
  return <span>{t("detail.archive.forever")}</span>
}
