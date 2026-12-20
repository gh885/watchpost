import { IconEdit } from "@sentry/icons/edit"
import { IconGlobe } from "@sentry/icons/globe"
import { IconTag } from "@sentry/icons/tag"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useRef, type MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { eventJsonUrl } from "#/domains/events/queries.ts"
import { IssueBreadcrumbs } from "#/domains/issues/detail/Breadcrumbs.tsx"
import { eventViewFrom, isValidTraceId } from "#/domains/issues/detail/event-view.ts"
import { EventContexts } from "#/domains/issues/detail/EventContexts.tsx"
import { EventExtra } from "#/domains/issues/detail/EventExtra.tsx"
import { EventGroupingInfo } from "#/domains/issues/detail/EventGroupingInfo.tsx"
import { EventMessage } from "#/domains/issues/detail/EventMessage.tsx"
import { EventRequest } from "#/domains/issues/detail/EventRequest.tsx"
import { EventSdk } from "#/domains/issues/detail/EventSdk.tsx"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { EventTags } from "#/domains/issues/detail/EventTags.tsx"
import {
  KeyValueColumns,
  KeyValueRow,
  KeyValueValue,
  splitIntoColumns,
} from "#/domains/issues/detail/KeyValue.tsx"
import { scrollElementIntoView } from "#/domains/issues/detail/scroll.ts"
import { IssueStackTrace } from "#/domains/issues/detail/StackTrace.tsx"
import { useStuck } from "#/domains/issues/detail/stuck.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { Button } from "@/index.ts"

const STICKY_HEADER_TOP = 91

const jumpTo = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault()
  const target = document.getElementById(id)
  if (target === null) return
  const trigger = target.querySelector<HTMLButtonElement>('[data-slot="event-section-trigger"]')
  if (trigger?.getAttribute("aria-expanded") === "false") trigger.click()
  window.history.replaceState(null, "", `#${id}`)
  window.requestAnimationFrame(() => {
    scrollElementIntoView(target)
  })
}

export function IssueEventBody({
  event,
  projectId,
  onShowTag,
}: {
  readonly event: StoredEvent
  readonly projectId: string
  readonly onShowTag: (key: string) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const headerRef = useRef<HTMLElement | null>(null)
  const stuck = useStuck(headerRef, STICKY_HEADER_TOP)
  const data = event.event
  const unknown = t("detail.event.unknown")
  const { trace, handled: handledOpt } = useMemo(() => eventViewFrom(event.raw), [event.raw])
  const handled = Option.match(handledOpt, {
    onNone: () => "--",
    onSome: (v) => (v ? t("detail.event.handledYes") : t("detail.event.handledNo")),
  })
  const jumpLinks = [
    ["highlights", t("detail.event.highlights")],
    ["stack-trace", t("detail.event.stackTrace")],
    ["breadcrumbs", t("detail.event.breadcrumbs")],
    ["trace", t("detail.event.trace")],
    ["tags", t("detail.event.tags")],
    ["context", t("detail.event.context")],
  ] as const
  const chips = [
    ["platform", data.platform, IconTerminal],
    ["release", data.release, IconTag],
    ["environment", data.environment, IconGlobe],
    ["level", data.level ?? unknown, IconWindow],
  ] as const
  const highlightItems = [
    { key: "handled", label: t("detail.event.handled"), value: handled },
    { key: "level", label: t("detail.event.level"), value: data.level ?? unknown },
    { key: "platform", label: t("detail.event.platform"), value: data.platform ?? unknown },
    { key: "release", label: t("detail.event.release"), value: data.release ?? unknown },
    {
      key: "environment",
      label: t("detail.event.environment"),
      value: data.environment ?? unknown,
    },
  ] as const

  return (
    <article className="mt-0.5 rounded-md border bg-card">
      <header
        ref={headerRef}
        data-stuck={stuck}
        className="console-issue-detail-event-header sticky z-1 grid min-h-11.25 items-center gap-2 border-b border-border-secondary bg-card px-3"
      >
        <span data-slot="sticky-backdrop" aria-hidden="true" />
        <div className="flex min-w-0 items-center gap-1.5 leading-snug">
          <span className="font-medium text-foreground">
            {t("detail.event.id", { id: data.event_id.slice(0, 8) })}
          </span>
          <span className="ml-3 text-foreground underline decoration-border-strong underline-offset-2">
            {formatTime(data.timestamp, i18n.language)}
          </span>
          <span className="h-3.5 w-px bg-border-strong" aria-hidden="true" />
          <a
            className="text-foreground underline decoration-border-strong underline-offset-2 hover:text-heading"
            href={eventJsonUrl(projectId, data.event_id)}
            target="_blank"
            rel="noreferrer"
          >
            {t("detail.event.json")}
          </a>
        </div>
        <nav
          className="flex items-center gap-1 text-xs leading-snug"
          aria-label={t("detail.event.jumpTo")}
        >
          <span className="text-muted-foreground">{t("detail.event.jumpTo")}</span>
          {jumpLinks.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-sm px-2 py-1.5 text-foreground transition-colors hover:bg-hover"
              onClick={jumpTo(id)}
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <div className="px-3 py-2">
        <div className="flex h-6 items-center gap-4 text-foreground">
          {data.user !== undefined && (
            <span className="flex items-center gap-2">
              <span
                className="flex size-5 items-center justify-center rounded-full bg-accent-muted text-xs font-medium uppercase"
                aria-hidden="true"
              >
                {(data.user.username ?? "?").slice(0, 1)}
              </span>
              <span className="console-issue-detail-event-user-name font-medium">
                {data.user.username ?? t("detail.event.anonymous")}
              </span>
            </span>
          )}
          {chips.map(
            ([key, value, Icon]) =>
              value !== undefined && (
                <span key={key} className="flex items-center gap-1 font-medium">
                  <span
                    className="flex size-4 items-center justify-center text-muted-foreground"
                    aria-hidden="true"
                  >
                    <Icon size="xs" />
                  </span>
                  {value}
                </span>
              ),
          )}
        </div>
        <EventSection
          id="highlights"
          title={t("detail.event.highlights")}
          persistKey="highlights"
          actions={
            <Button size="xs" variant="outline">
              <IconEdit size="xs" aria-hidden="true" />
              {t("detail.event.edit")}
            </Button>
          }
        >
          <KeyValueColumns
            columns={splitIntoColumns(highlightItems, 2, (item) => item.key).map((column) => ({
              id: column.id,
              rows: column.items.map((item) => (
                <KeyValueRow key={item.key} label={item.label}>
                  <KeyValueValue value={item.value} />
                </KeyValueRow>
              )),
            }))}
          />
        </EventSection>
        <EventMessage event={event} />
        <IssueStackTrace event={event} projectId={projectId} />
        <IssueBreadcrumbs event={event} />
        <EventSection id="trace" title={t("detail.event.trace")} persistKey="trace" deferred>
          <div className="flex flex-col gap-1 rounded-md border bg-surface p-3">
            <p className="flex h-5 items-center gap-1 leading-5 text-foreground">
              <span className="w-24 shrink-0 truncate text-muted-foreground">
                {t("detail.event.traceId")}
              </span>
              {Option.match(trace.traceId, {
                onNone: () => <span className="font-mono text-accent-foreground">{unknown}</span>,
                onSome: (traceId) =>
                  isValidTraceId(traceId) ? (
                    <Link
                      to="/traces/$traceId"
                      params={{ traceId }}
                      search={{ projectId }}
                      className="min-w-0 truncate font-mono text-link hover:underline"
                    >
                      {traceId}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate font-mono text-accent-foreground">
                      {traceId}
                    </span>
                  ),
              })}
            </p>
            <p className="flex h-5 items-center gap-1 leading-5 text-foreground">
              <span className="w-24 shrink-0 truncate text-muted-foreground">
                {t("detail.event.spanId")}
              </span>
              <span className="min-w-0 truncate font-mono text-accent-foreground">
                {Option.getOrElse(trace.spanId, () => unknown)}
              </span>
            </p>
          </div>
        </EventSection>
        <EventRequest event={event} />
        <EventTags event={event} onShowTag={onShowTag} />
        <EventContexts event={event} projectId={projectId} />
        <EventExtra event={event} />
        <EventSdk event={event} />
        <EventGroupingInfo event={event} />
      </div>
    </article>
  )
}
