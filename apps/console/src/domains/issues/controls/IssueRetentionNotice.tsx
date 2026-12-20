import { useTranslation } from "react-i18next"

import { usePublicConfig } from "#/shared/api/public-config.ts"
import { dateFormat } from "#/shared/lib/format.ts"

const UTC_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
}

export function IssueRetentionNotice({ start }: { readonly start: number | undefined }) {
  const { t, i18n } = useTranslation("issues")
  const retentionStart = usePublicConfig().eventRetentionStart
  if (start === undefined || retentionStart === undefined || start >= retentionStart) return null
  const boundary = dateFormat(i18n.language, UTC_DATE_OPTIONS).format(
    new Date(retentionStart * 1000),
  )
  return (
    <div
      role="status"
      data-slot="issue-retention-notice"
      className="mb-2 rounded-md border border-dashed p-2 text-xs text-muted-foreground"
    >
      {t("range.retention", { date: boundary })}
    </div>
  )
}
