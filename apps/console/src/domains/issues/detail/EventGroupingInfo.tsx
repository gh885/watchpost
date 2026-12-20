import { IconCheckmark } from "@sentry/icons/checkmark"
import type { StoredEvent } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { KeyValueCard, KeyValueRow } from "#/domains/issues/detail/KeyValue.tsx"
import { StructuredValue } from "#/domains/issues/detail/StructuredData.tsx"

const capitalize = (value: string): string =>
  value === "" ? value : `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`

export function EventGroupingInfo({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const grouping = event.grouping
  return (
    <EventSection
      id="grouping-info"
      title={t("detail.event.groupingInfo")}
      persistKey="grouping-info"
      initialCollapse
      deferred
    >
      <div className="console-issue-detail-grouping">
        <p className="console-issue-detail-grouping-summary">
          <strong>{t("detail.event.groupedBy")}</strong> {grouping.source}
        </p>
        <div className="console-issue-detail-grouping-variant-title">
          <span className="console-issue-detail-grouping-check">
            <IconCheckmark aria-hidden="true" size="sm" />
          </span>
          <span>{capitalize(grouping.source)}</span>
        </div>
        <KeyValueCard variant="label">
          <KeyValueRow label={t("detail.event.groupingHash")} variant="label">
            <span className="console-issue-detail-kv-text">{grouping.hash}</span>
          </KeyValueRow>
          <KeyValueRow label={t("detail.event.groupingConfig")} variant="label">
            <span className="console-issue-detail-kv-text">{grouping.strategy}</span>
          </KeyValueRow>
          <KeyValueRow label={t("detail.event.grouping")} variant="label">
            <StructuredValue
              value={grouping.components}
              maxDepth={2}
              autoCollapseLimit={5}
              quotedStrings={false}
              base
            />
          </KeyValueRow>
        </KeyValueCard>
      </div>
    </EventSection>
  )
}
