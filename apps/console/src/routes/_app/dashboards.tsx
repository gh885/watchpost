import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { pageHead } from "#/shared/router/route.ts"
import { PlaceholderPage } from "@/components/page-header.tsx"

export const Route = createFileRoute("/_app/dashboards")({
  staticData: { section: "dashboards" },
  head: pageHead("nav:sections.dashboards"),
  component: DashboardsPage,
})

function DashboardsPage() {
  const { t } = useTranslation("nav")
  return <PlaceholderPage title={t("sections.dashboards")} />
}
