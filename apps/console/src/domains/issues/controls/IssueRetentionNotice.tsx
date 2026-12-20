import { useTranslation } from "react-i18next"

import { useEventRetentionStart } from "#/shared/api/public-config.ts"
import { utcDateFormat } from "#/shared/lib/intl.ts"

export function IssueRetentionNotice({ start }: { readonly start: number | undefined }) {
  const { t, i18n } = useTranslation("issues")
  const retentionStart = useEventRetentionStart()
  if (start === undefined || retentionStart === undefined || start >= retentionStart) return null
  const boundary = utcDateFormat(i18n.language).format(new Date(retentionStart * 1000))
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
