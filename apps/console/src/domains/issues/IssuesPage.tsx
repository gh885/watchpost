import { ArrowUpDownIcon, ChevronDownIcon, InboxIcon, PlusIcon, SearchIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Input,
} from "@watchpost/ui"

import type { IssueStatus } from "#/domains/issues/model.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { viewLabel } from "#/layout/nav.ts"

const SAMPLE_PROJECT_SLUG = "javascript-vue"

export function IssuesPage({ status }: { readonly status?: IssueStatus }) {
  const { t } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const { t: tn } = useTranslation("nav")

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-1.5">
            <span>{t("title")}</span>
            <span className="font-normal text-muted-foreground">{viewLabel(tn, status)}</span>
          </span>
        }
        actions={
          <>
            <Button variant="outline" size="xs">
              <ArrowUpDownIcon />
              {t("sort.recommended")}
            </Button>
            <Button variant="outline" size="xs">
              <PlusIcon />
              {t("actions.newView")}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Button variant="outline" size="xs">
          {SAMPLE_PROJECT_SLUG}
          <ChevronDownIcon />
        </Button>
        <Button variant="outline" size="xs">
          {tc("filters.environment.all")}
          <ChevronDownIcon />
        </Button>
        <Button variant="outline" size="xs">
          {tc("filters.range.last14Days")}
          <ChevronDownIcon />
        </Button>
      </div>

      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
        <Input placeholder={t("search.placeholder")} aria-label={t("search.placeholder")} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1">{t("columns.issue")}</span>
            <span className="w-24">{t("columns.lastSeen")}</span>
            <span className="w-24">{t("columns.firstSeen")}</span>
            <span className="w-16">{t("columns.eventCount")}</span>
            <span className="w-24">{t("columns.trend")}</span>
          </div>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon />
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
