import { IconCheckmark } from "@sentry/icons/checkmark"
import type { StoredEvent } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow } from "./KeyValue.tsx"
import { StructuredValue } from "./StructuredData.tsx"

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
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm leading-snug text-foreground">
          <strong>{t("detail.event.groupedBy")}</strong> {grouping.source}
        </p>
        <div className="flex items-center gap-2 text-sm leading-snug font-medium text-foreground">
          <span className="flex text-success">
            <IconCheckmark aria-hidden="true" className="size-3.5" />
          </span>
          <span>{capitalize(grouping.source)}</span>
        </div>
        <KeyValueCard variant="label">
          <KeyValueRow label={t("detail.event.groupingHash")} variant="label">
            <span className="text-foreground">{grouping.hash}</span>
          </KeyValueRow>
          <KeyValueRow label={t("detail.event.groupingConfig")} variant="label">
            <span className="text-foreground">{grouping.strategy}</span>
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
