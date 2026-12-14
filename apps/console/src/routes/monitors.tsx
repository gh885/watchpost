import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/index.ts"

export const Route = createFileRoute("/monitors")({ component: MonitorsPage })

function MonitorsPage() {
  const { t } = useTranslation("nav")
  return (
    <>
      <PageHeader title={t("sections.monitors")} />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("sections.monitors")}</EmptyTitle>
          <EmptyDescription>{t("preview.unavailable")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  )
}
