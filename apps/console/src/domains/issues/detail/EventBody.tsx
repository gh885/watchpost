import { IconChevron } from "@sentry/icons/chevron"
import { IconEdit } from "@sentry/icons/edit"
import { IconGlobe } from "@sentry/icons/globe"
import { IconTag } from "@sentry/icons/tag"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Option } from "effect"
import { useRef, type MouseEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/index.ts"
import type { EventExtras } from "#/domains/issues/detail/demo.ts"
import { scrollElementIntoView } from "#/domains/issues/detail/scroll.ts"
import { useStuck } from "#/domains/issues/detail/stuck.ts"
import type { StoredEvent } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"

function EventSection({
  id,
  title,
  actions,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly actions?: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <section id={id} className="console-issue-detail-event-section">
      <div className="console-issue-detail-event-section-header">
        <h3 className="console-issue-detail-event-section-title">
          <IconChevron direction="down" size="xs" aria-hidden="true" />
          {title}
        </h3>
        {actions === undefined ? null : (
          <div className="console-issue-detail-event-section-actions">{actions}</div>
        )}
      </div>
      {children === undefined ? null : (
        <div className="console-issue-detail-event-section-body">{children}</div>
      )}
    </section>
  )
}

function HighlightRow({
  label,
  value,
  tone,
}: {
  readonly label: string
  readonly value: string
  readonly tone?: "plain"
}) {
  return (
    <div className="console-issue-detail-highlight-row" data-tone={tone}>
      <span className="console-issue-detail-highlight-key">{label}</span>
      <span className="console-issue-detail-highlight-value">{value}</span>
    </div>
  )
}

function EventChip({ icon, value }: { readonly icon: ReactNode; readonly value: string }) {
  return (
    <span className="console-issue-detail-event-chip">
      <span className="console-issue-detail-event-chip-icon" aria-hidden="true">
        {icon}
      </span>
      {value}
    </span>
  )
}

const STICKY_STACK = 136

const STICKY_HEADER_TOP = 91

const JUMP_LINKS = ["highlights", "stack-trace", "breadcrumbs", "trace", "tags", "context"] as const

function splitInHalf<T>(items: readonly T[]): readonly [readonly T[], readonly T[]] {
  const middle = Math.ceil(items.length / 2)
  return [items.slice(0, middle), items.slice(middle)]
}

const JUMP_KEYS: Record<(typeof JUMP_LINKS)[number], string> = {
  highlights: "highlights",
  "stack-trace": "stackTrace",
  breadcrumbs: "breadcrumbs",
  trace: "trace",
  tags: "tags",
  context: "context",
}

function jumpTo(id: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    const target = document.getElementById(id)
    if (target === null) return
    scrollElementIntoView(target, STICKY_STACK)
    window.history.replaceState(null, "", `#${id}`)
  }
}

export function IssueEventBody({
  event,
  extras,
}: {
  readonly event: StoredEvent
  readonly extras: EventExtras
}) {
  const { t, i18n } = useTranslation("issues")
  const headerRef = useRef<HTMLElement | null>(null)
  const stuck = useStuck(headerRef, STICKY_HEADER_TOP)
  const data = event.event
  const frames = Option.fromUndefinedOr(data.exception).pipe(
    Option.flatMap((exception) => Option.fromUndefinedOr(exception.values[0])),
    Option.flatMap((value) => Option.fromUndefinedOr(value.stacktrace)),
    Option.map((stacktrace) => stacktrace.frames),
    Option.getOrElse(() => []),
  )
  return (
    <article className="console-issue-detail-event">
      <header ref={headerRef} data-stuck={stuck} className="console-issue-detail-event-header">
        <div className="console-issue-detail-event-id">
          <span className="console-issue-detail-event-id-label">
            {t("detail.event.id", { id: data.event_id.slice(0, 8) })}
          </span>
          <span className="console-issue-detail-event-time">
            {formatTime(data.timestamp, i18n.language)}
          </span>
          <span className="console-issue-detail-event-divider" aria-hidden="true" />
          <span className="console-issue-detail-event-json">{t("detail.event.json")}</span>
        </div>
        <nav className="console-issue-detail-event-jump" aria-label={t("detail.event.jumpTo")}>
          <span className="console-issue-detail-event-jump-label">{t("detail.event.jumpTo")}</span>
          {JUMP_LINKS.map((id) => (
            <a
              key={id}
              href={`#${id}`}
              className="console-issue-detail-event-jump-link"
              onClick={jumpTo(id)}
            >
              {t(`detail.event.${JUMP_KEYS[id]}`)}
            </a>
          ))}
        </nav>
      </header>
      <div className="console-issue-detail-event-body">
        <div className="console-issue-detail-event-meta">
          {Option.match(Option.fromUndefinedOr(data.user), {
            onNone: () => null,
            onSome: (user) => (
              <span className="console-issue-detail-event-user">
                <span className="console-issue-detail-event-avatar" aria-hidden="true">
                  {Option.getOrElse(Option.fromUndefinedOr(user.username), () => "?").slice(0, 1)}
                </span>
                <span className="console-issue-detail-event-user-name">
                  {Option.getOrElse(Option.fromUndefinedOr(user.username), () =>
                    t("detail.event.anonymous"),
                  )}
                </span>
              </span>
            ),
          })}
          {Option.match(Option.fromUndefinedOr(data.platform), {
            onNone: () => null,
            onSome: (platform) => <EventChip icon={<IconTerminal size="xs" />} value={platform} />,
          })}
          {Option.match(Option.fromUndefinedOr(data.release), {
            onNone: () => null,
            onSome: (release) => <EventChip icon={<IconTag size="xs" />} value={release} />,
          })}
          {Option.match(Option.fromUndefinedOr(data.environment), {
            onNone: () => null,
            onSome: (environment) => (
              <EventChip icon={<IconGlobe size="xs" />} value={environment} />
            ),
          })}
          <EventChip
            icon={<IconWindow size="xs" />}
            value={Option.getOrElse(Option.fromUndefinedOr(data.level), () =>
              t("detail.event.unknown"),
            )}
          />
        </div>
        <hr className="console-issue-detail-event-rule" />
        <EventSection
          id="highlights"
          title={t("detail.event.highlights")}
          actions={
            <Button size="xs" variant="outline">
              <IconEdit size="xs" aria-hidden="true" />
              {t("detail.event.edit")}
            </Button>
          }
        >
          <div className="console-issue-detail-highlights">
            <div className="console-issue-detail-highlight-group">
              <HighlightRow label={t("detail.event.handled")} value="--" />
              <HighlightRow
                label={t("detail.event.level")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.level), () =>
                  t("detail.event.unknown"),
                )}
              />
              <HighlightRow
                label={t("detail.event.platform")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.platform), () =>
                  t("detail.event.unknown"),
                )}
              />
            </div>
            <div className="console-issue-detail-highlight-group">
              <HighlightRow
                label={t("detail.event.release")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.release), () =>
                  t("detail.event.unknown"),
                )}
                tone="plain"
              />
              <HighlightRow
                label={t("detail.event.environment")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.environment), () =>
                  t("detail.event.unknown"),
                )}
                tone="plain"
              />
            </div>
          </div>
        </EventSection>
        <hr className="console-issue-detail-event-rule" />
        <EventSection
          id="stack-trace"
          title={t("detail.event.stackTrace")}
          actions={
            <>
              <Button size="xs" variant="outline">
                {t("detail.event.display")}
              </Button>
              <Button size="xs" variant="outline">
                {t("detail.event.copyAs")}
              </Button>
            </>
          }
        >
          {frames.length === 0 ? (
            <p className="console-issue-detail-event-empty">{t("detail.event.noFrames")}</p>
          ) : (
            <ol className="console-issue-detail-frames">
              {frames.map((frame, index) => (
                <li
                  key={`${frame.filename ?? ""}-${frame.lineno ?? index}`}
                  className="console-issue-detail-frame"
                  data-in-app={frame.in_app === true}
                >
                  <span className="console-issue-detail-frame-function">
                    {Option.getOrElse(Option.fromUndefinedOr(frame.function), () => "anonymous")}
                  </span>
                  <span className="console-issue-detail-frame-file">
                    {Option.getOrElse(Option.fromUndefinedOr(frame.filename), () => "")}
                    {frame.lineno === undefined ? "" : `:${frame.lineno}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </EventSection>
        <hr className="console-issue-detail-event-rule" />
        <EventSection id="breadcrumbs" title={t("detail.event.breadcrumbs")}>
          <div className="console-issue-detail-panel">
            <ol className="console-issue-detail-crumbs">
              {extras.crumbs.map((crumb) => (
                <li key={`${crumb.time}-${crumb.category}`} className="console-issue-detail-crumb">
                  <span className="console-issue-detail-crumb-time">{crumb.time}</span>
                  <span className="console-issue-detail-crumb-category">{crumb.category}</span>
                  <span className="console-issue-detail-crumb-message">
                    {t(`detail.crumb.${crumb.message}`)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </EventSection>
        <hr className="console-issue-detail-event-rule" />
        <EventSection id="trace" title={t("detail.event.trace")}>
          <div className="console-issue-detail-panel console-issue-detail-trace">
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-highlight-key">
                {t("detail.event.traceId")}
              </span>
              <span className="console-issue-detail-trace-value">{extras.traceId}</span>
            </p>
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-highlight-key">{t("detail.event.spanId")}</span>
              <span className="console-issue-detail-trace-value">{extras.spanId}</span>
            </p>
          </div>
        </EventSection>
        <hr className="console-issue-detail-event-rule" />
        <EventSection id="tags" title={t("detail.event.tags")}>
          <div className="console-issue-detail-highlights">
            {splitInHalf(extras.tags).map((group, index) => (
              <div key={index} className="console-issue-detail-highlight-group">
                {group.map((tag) => (
                  <HighlightRow key={tag.key} label={tag.key} value={tag.value} />
                ))}
              </div>
            ))}
          </div>
        </EventSection>
        <hr className="console-issue-detail-event-rule" />
        <EventSection id="context" title={t("detail.event.context")}>
          <div className="console-issue-detail-panel">
            <div className="console-issue-detail-highlights">
              <div className="console-issue-detail-highlight-group">
                <HighlightRow label={t("detail.event.platform")} value="javascript" />
                <HighlightRow label={t("detail.event.environment")} value="staging" />
              </div>
              <div className="console-issue-detail-highlight-group">
                <HighlightRow label={t("detail.event.release")} value="2.14.0" />
                <HighlightRow label={t("detail.event.level")} value="error" />
              </div>
            </div>
          </div>
        </EventSection>
      </div>
    </article>
  )
}
