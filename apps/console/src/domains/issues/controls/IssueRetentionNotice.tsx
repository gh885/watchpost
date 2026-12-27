import { useTranslation } from "react-i18next"

import { usePublicConfig } from "#/shared/api/public-config.ts"
import { formatUtcDate } from "#/shared/format.ts"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"

export function IssueRetentionNotice({ start }: { readonly start: number | undefined }) {
  const { t, i18n } = useTranslation("issues")
  const retentionStart = usePublicConfig().eventRetentionStart
  if (start === undefined || retentionStart === undefined || start >= retentionStart) return null
  const boundary = formatUtcDate(retentionStart, i18n.language)
  return (
    <Alert role="status" data-slot="issue-retention-notice" className="mb-2">
      <AlertDescription>{t("range.retention", { date: boundary })}</AlertDescription>
    </Alert>
  )
}
