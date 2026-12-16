import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { PlaceholderPage } from "#/layout/PageHeader.tsx"

export const Route = createFileRoute("/monitors")({ component: MonitorsPage })

function MonitorsPage() {
  const { t } = useTranslation("nav")
  return <PlaceholderPage title={t("sections.monitors")} />
}
