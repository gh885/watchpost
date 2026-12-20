import { IconOpen } from "@sentry/icons/open"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { messageFrom } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { KeyValueCard, KeyValueRow } from "#/domains/issues/detail/KeyValue.tsx"
import { StructuredValue } from "#/domains/issues/detail/StructuredData.tsx"

const URL_PATTERN = /(https?:\/\/[^\s]+)/giu

type TextPart = {
  readonly id: string
  readonly text: string
  readonly url: boolean
}

function linkify(text: string): readonly TextPart[] {
  const counts = new Map<string, number>()
  return text
    .split(URL_PATTERN)
    .filter((part) => part !== "")
    .map((part) => {
      const base = part.slice(0, 24)
      const count = counts.get(base) ?? 0
      counts.set(base, count + 1)
      return { id: `${base}-${count}`, text: part, url: /^https?:\/\//u.test(part) }
    })
}

function MessageText({ text }: { readonly text: string }) {
  return (
    <>
      {linkify(text).map((part): ReactNode =>
        part.url ? (
          <a
            key={part.id}
            className="console-issue-detail-message-link"
            href={part.text}
            target="_blank"
            rel="noreferrer"
          >
            {part.text}
            <IconOpen
              aria-hidden="true"
              size="xs"
              className="console-issue-detail-message-link-icon"
            />
          </a>
        ) : (
          <span key={part.id}>{part.text}</span>
        ),
      )}
    </>
  )
}

function paramEntries(
  params: readonly unknown[],
): readonly { readonly key: string; readonly value: unknown }[] {
  return params.map((value, index) => ({ key: `#${index}`, value }))
}

export function EventMessage({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const message = useMemo(() => messageFrom(event), [event])
  return Option.match(message, {
    onNone: () => null,
    onSome: (view) => (
      <EventSection id="message" title={t("detail.event.message")} persistKey="message" deferred>
        {Option.match(view.formatted, {
          onNone: () => null,
          onSome: (formatted) => (
            <pre className="console-issue-detail-message-text">
              <MessageText text={formatted} />
            </pre>
          ),
        })}
        {Option.match(view.params, {
          onNone: () => null,
          onSome: (params) => (
            <KeyValueCard variant="label">
              {paramEntries(params).map((entry) => (
                <KeyValueRow key={entry.key} label={entry.key} variant="label">
                  <StructuredValue
                    value={entry.value}
                    maxDepth={2}
                    autoCollapseLimit={5}
                    quotedStrings={false}
                    base
                  />
                </KeyValueRow>
              ))}
            </KeyValueCard>
          ),
        })}
      </EventSection>
    ),
  })
}
