import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { sdkFrom } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue } from "#/domains/issues/detail/KeyValue.tsx"

export function EventSdk({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const sdk = useMemo(() => sdkFrom(event.raw), [event.raw])
  return Option.match(sdk, {
    onNone: () => null,
    onSome: (view) => (
      <EventSection
        id="sdk"
        title={t("detail.event.sdk")}
        persistKey="sdk"
        initialCollapse
        deferred
      >
        <KeyValueCard variant="label">
          {Option.match(view.name, {
            onNone: () => null,
            onSome: (name) => (
              <KeyValueRow label={t("detail.event.name")} variant="label">
                <KeyValueValue value={name} />
              </KeyValueRow>
            ),
          })}
          {Option.match(view.version, {
            onNone: () => null,
            onSome: (version) => (
              <KeyValueRow label={t("detail.event.version")} variant="label">
                <KeyValueValue value={version} />
              </KeyValueRow>
            ),
          })}
        </KeyValueCard>
      </EventSection>
    ),
  })
}
