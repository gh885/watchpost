import { IconEdit } from "@sentry/icons/edit"
import { IconGlobe } from "@sentry/icons/globe"
import { IconTag } from "@sentry/icons/tag"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { eventJsonUrl } from "#/domains/events/queries.ts"
import { formatTime } from "#/shared/lib/format.ts"
import { useStuck } from "#/shared/lib/stuck.ts"
import { Button } from "@/index.ts"

import { EventBreadcrumbs } from "./breadcrumbs/Breadcrumbs.tsx"
import { eventViewFrom, isValidTraceId } from "./event-view.ts"
import { EventContexts } from "./EventContexts.tsx"
import { EventExtra } from "./EventExtra.tsx"
import { EventGroupingInfo } from "./EventGroupingInfo.tsx"
import { EventMessage } from "./EventMessage.tsx"
import { EventRequest } from "./EventRequest.tsx"
import { EventSdk } from "./EventSdk.tsx"
import { EventSection } from "./EventSection.tsx"
import { EventTags } from "./EventTags.tsx"
import { KeyValueColumns, KeyValueRow, KeyValueValue, splitIntoColumns } from "./KeyValue.tsx"
import { EventStackTrace } from "./stack-trace/StackTrace.tsx"
import { EventTracePreview } from "./TracePreview.tsx"

const STICKY_HEADER_TOP = 91

const openSection = (id: string): HTMLElement | null => {
  const target = document.getElementById(id)
  if (target === null) return null
  const trigger = target.querySelector<HTMLButtonElement>('[data-slot="event-section-trigger"]')
  if (trigger?.getAttribute("aria-expanded") === "false") trigger.click()
  return target
}

export function EventBody({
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
  const [renderAllSections, setRenderAllSections] = useState(false)
  const [jumpCount, setJumpCount] = useState(0)
  const pendingJumpIdRef = useRef<string | null>(null)
  const requestJump = useCallback((id: string, updateHash: boolean) => {
    if (openSection(id) === null) return
    if (updateHash) window.history.replaceState(null, "", `#${id}`)
    pendingJumpIdRef.current = id
    setRenderAllSections(true)
    setJumpCount((count) => count + 1)
  }, [])
  const jumpTo = (id: string) => (clickEvent: MouseEvent<HTMLAnchorElement>) => {
    clickEvent.preventDefault()
    requestJump(id, true)
  }
  useEffect(() => {
    const pendingJumpId = pendingJumpIdRef.current
    if (pendingJumpId === null) return undefined
    pendingJumpIdRef.current = null
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(pendingJumpId)
      if (target !== null) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
      }
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [jumpCount])
  useEffect(() => {
    const jumpFromHash = () => {
      const id = window.location.hash.slice(1)
      if (id !== "") requestJump(id, false)
    }
    if (window.location.hash !== "") jumpFromHash()
    window.addEventListener("hashchange", jumpFromHash)
    return () => {
      window.removeEventListener("hashchange", jumpFromHash)
    }
  }, [requestJump])
  const data = event.event
  const unknown = t("detail.event.unknown")
  const { trace, handled: handledOpt } = useMemo(() => eventViewFrom(event.raw), [event.raw])
  const handled = Option.match(handledOpt, {
    onNone: () => "--",
    onSome: (v) => (v ? t("detail.event.handledYes") : t("detail.event.handledNo")),
  })
  const traceId = Option.getOrNull(trace.traceId)
  const tracePreviewId = traceId !== null && isValidTraceId(traceId) ? traceId : null
  const jumpLinks = [
    ["highlights", t("detail.event.highlights")],
    ["stack-trace", t("detail.event.stackTrace")],
    ["breadcrumbs", t("detail.event.breadcrumbs")],
    ...(tracePreviewId === null ? [] : [["trace", t("detail.event.trace")] as const]),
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
    <article
      className="console-issue-detail-event mt-0.5 rounded-md border bg-card"
      data-render-all-sections={renderAllSections || undefined}
    >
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
        <EventStackTrace event={event} projectId={projectId} />
        <EventBreadcrumbs event={event} />
        {tracePreviewId !== null && (
          <EventTracePreview
            traceId={tracePreviewId}
            projectId={projectId}
            eventId={data.event_id}
            spanId={trace.spanId}
          />
        )}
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
