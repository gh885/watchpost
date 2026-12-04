import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@watchpost/ui"
import { PageHeader } from "#/layout/PageHeader.tsx"

export const Route = createFileRoute("/dashboards")({ component: DashboardsPage })

function DashboardsPage() {
  const { t } = useTranslation("nav")
  return (
    <>
      <PageHeader title={t("sections.dashboards")} />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("sections.dashboards")}</EmptyTitle>
          <EmptyDescription>{t("preview.unavailable")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  )
}
