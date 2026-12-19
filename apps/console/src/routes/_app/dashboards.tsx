import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { PlaceholderPage } from "#/layout/PageHeader.tsx"

export const Route = createFileRoute("/_app/dashboards")({
  staticData: { section: "dashboards" },
  component: DashboardsPage,
})

function DashboardsPage() {
  const { t } = useTranslation("nav")
  return <PlaceholderPage title={t("sections.dashboards")} />
}
