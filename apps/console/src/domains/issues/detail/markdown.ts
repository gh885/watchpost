import type { Issue, StoredEvent } from "@watchpost/contract"
import { Option, Predicate } from "effect"
import type { TFunction } from "i18next"

import { breadcrumbsFrom } from "#/domains/events/detail/breadcrumbs/parse.ts"
import { contextsFrom, tagsFrom } from "#/domains/events/detail/event-view.ts"
import { dateFormat } from "#/shared/lib/format.ts"

const UTC_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
  timeZoneName: "short",
}

export type MarkdownInput = {
  readonly issue: Issue
  readonly slug: string
  readonly event: StoredEvent
  readonly locale: string
  readonly t: TFunction<"issues">
}

const FENCE = "```"

const field = (value: unknown, key: string): Option.Option<string> => {
  if (!Predicate.isObject(value)) return Option.none()
  const entry = value[key]
  return typeof entry === "string" && entry !== "" ? Option.some(entry) : Option.none()
}

const label = (name: string, value: string): string => `**${name}:** ${value}`

const section = (title: string, body: string): string => `## ${title}\n${body}`

function requestLine(event: StoredEvent): Option.Option<string> {
  const request = event.raw.request
  return Option.map(field(request, "url"), (url) =>
    Option.match(field(request, "method"), {
      onNone: () => url,
      onSome: (method) => `${method} ${url}`,
    }),
  )
}

function exceptionBody(event: StoredEvent, t: TFunction<"issues">): readonly string[] {
  const values = Option.fromUndefinedOr(event.event.exception).pipe(
    Option.flatMap((exception) => Option.fromUndefinedOr(exception.values)),
    Option.getOrElse(() => []),
  )
  const lines: string[] = []
  for (const value of values) {
    lines.push([value.type, value.value].filter((part) => part !== undefined).join(": "))
    const frames = Option.fromUndefinedOr(value.stacktrace).pipe(
      Option.map((stacktrace) => stacktrace.frames),
      Option.getOrElse(() => []),
    )
    if (frames.length === 0) continue
    lines.push(FENCE)
    for (const frame of frames) {
      const place = [frame.filename, frame.lineno].filter((part) => part !== undefined).join(":")
      const scope = frame.in_app === true ? t("detail.copyAs.inApp") : t("detail.copyAs.notInApp")
      lines.push(`${frame.function ?? ""} in ${place} ${scope}`.trim())
    }
    lines.push(FENCE)
  }
  return lines
}

function breadcrumbBody(event: StoredEvent): readonly string[] {
  return breadcrumbsFrom(event.raw).map(
    (crumb) =>
      `[${Option.getOrElse(crumb.level, () => "info")}] ${Option.getOrElse(crumb.category, () => "default")}: ${Option.getOrElse(crumb.message, () => "")}`,
  )
}

function contextBody(event: StoredEvent): readonly string[] {
  const lines: string[] = []
  for (const context of contextsFrom(event.raw)) {
    lines.push(context.name)
    for (const entry of context.entries) lines.push(`${entry.key}: ${entry.value}`)
    lines.push("")
  }
  return lines
}

function userBody(event: StoredEvent, t: TFunction<"issues">): readonly string[] {
  const user = event.raw.user
  const fields = [
    [t("detail.copyAs.userId"), field(user, "id")],
    [t("detail.copyAs.userEmail"), field(user, "email")],
    [t("detail.copyAs.userName"), field(user, "username")],
    [t("detail.copyAs.userIp"), field(user, "ip_address")],
  ] as const
  return fields.flatMap(([name, value]) =>
    Option.match(value, {
      onNone: () => [],
      onSome: (text) => [label(name, text)],
    }),
  )
}

export function eventMarkdown({ issue, slug, event, locale, t }: MarkdownInput): string {
  const summary = [
    issue.title,
    Option.match(field(event.raw, "transaction"), {
      onNone: () => undefined,
      onSome: (transaction) => label(t("detail.copyAs.transaction"), transaction),
    }),
    Option.match(issue.location, {
      onNone: () => undefined,
      onSome: (location) =>
        label(
          t("detail.copyAs.culprit"),
          [location.filename, location.lineno].filter((part) => part !== undefined).join(":"),
        ),
    }),
    label(
      t("detail.copyAs.date"),
      dateFormat(locale, UTC_DATE_TIME_OPTIONS).format(new Date(event.event.timestamp * 1000)),
    ),
  ]
  const blocks = [
    [label(t("detail.copyAs.issueId"), issue.id), label(t("detail.copyAs.project"), slug)].join(
      "\n",
    ),
    section(t("detail.copyAs.title"), summary.filter((line) => line !== undefined).join("\n")),
  ]

  const optional: readonly (readonly [string, readonly string[]])[] = [
    [t("detail.copyAs.exception"), exceptionBody(event, t)],
    [t("detail.event.breadcrumbs"), breadcrumbBody(event)],
    [t("detail.copyAs.request"), Option.toArray(requestLine(event))],
    [t("detail.event.tags"), tagsFrom(event.raw).map((tag) => label(tag.key, tag.value))],
    [t("detail.copyAs.user"), userBody(event, t)],
    [t("detail.copyAs.contexts"), contextBody(event)],
  ]
  for (const [title, body] of optional) {
    if (body.length > 0) blocks.push(section(title, body.join("\n")))
  }
  return `${blocks.join("\n\n")}\n`
}
