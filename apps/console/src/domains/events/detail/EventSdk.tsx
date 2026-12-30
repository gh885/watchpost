import type { StoredEvent } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { sdkFrom } from "./event-view.ts"
import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue } from "./KeyValue.tsx"

export function EventSdk({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const sdk = sdkFrom(event.raw)
  if (sdk === undefined) return null
  return (
    <EventSection id="sdk" title={t("detail.event.sdk")} persistKey="sdk" initialCollapse deferred>
      <KeyValueCard variant="label">
        {sdk.name !== undefined && (
          <KeyValueRow label={t("detail.event.name")} variant="label">
            <KeyValueValue value={sdk.name} />
          </KeyValueRow>
        )}
        {sdk.version !== undefined && (
          <KeyValueRow label={t("detail.event.version")} variant="label">
            <KeyValueValue value={sdk.version} />
          </KeyValueRow>
        )}
      </KeyValueCard>
    </EventSection>
  )
}
