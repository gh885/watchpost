import { ChevronDownIcon, LayersIcon, RefreshCwIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@watchpost/ui"

import { PageHeader } from "#/layout/PageHeader.tsx"

export function EventsPage() {
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <Button variant="outline" size="xs">
            <RefreshCwIcon />
            {tc("actions.refresh")}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Button variant="outline" size="xs">
          {tc("filters.environment.all")}
          <ChevronDownIcon />
        </Button>
        <Button variant="outline" size="xs">
          {tc("filters.release.all")}
          <ChevronDownIcon />
        </Button>
        <Button variant="outline" size="xs">
          {tc("filters.range.last14Days")}
          <ChevronDownIcon />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1">{t("columns.event")}</span>
            <span className="w-32">{t("columns.issue")}</span>
            <span className="w-16">{t("columns.level")}</span>
            <span className="w-24">{t("columns.environment")}</span>
            <span className="w-28">{t("columns.publishedAt")}</span>
          </div>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayersIcon />
              </EmptyMedia>
              <EmptyTitle>{t("empty.title")}</EmptyTitle>
              <EmptyDescription>{t("empty.description")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      </div>
    </>
  )
}
