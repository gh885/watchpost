import { useTranslation } from "react-i18next"
import { Badge } from "@watchpost/ui"
import type { IssueStatus } from "#/shared/api/client.ts"

const VARIANTS = {
  unresolved: "destructive",
  resolved: "secondary",
  ignored: "secondary",
} as const

export function IssueStatusBadge({ status }: { readonly status: IssueStatus }) {
  const { t } = useTranslation("common")
  const labels = {
    unresolved: t("status.unresolved"),
    resolved: t("status.resolved"),
    ignored: t("status.ignored"),
  }
  return <Badge variant={VARIANTS[status]}>{labels[status]}</Badge>
}
