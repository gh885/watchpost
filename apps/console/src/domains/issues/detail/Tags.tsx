import { useQuery } from "@tanstack/react-query"
import type { IssueId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { issueQueries } from "#/domains/issues/queries.ts"
import { numberFormat } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import { Button } from "@/components/ui/button.tsx"
import { Progress } from "@/components/ui/progress.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"

const PERCENT_OPTIONS: Intl.NumberFormatOptions = {
  style: "percent",
  maximumFractionDigits: 0,
}

export function IssueTagsPanel({
  projectId,
  issueId,
  environment,
  start,
  end,
  onShowAll,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly onShowAll: () => void
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const query = useQuery(
    issueQueries.tags(
      projectId,
      issueId,
      compact({ environment, start, end, sort: "-count", offset: 0 }),
    ),
  )
  return (
    <section
      className="flex w-87 shrink-0 flex-col justify-center gap-1 rounded-md border bg-card px-3 py-1.5"
      aria-label={t("detail.tags.label")}
    >
      {query.isPending ? (
        <div className="flex flex-col gap-1.5 py-1">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3.5 w-3/4" />
        </div>
      ) : query.isLoadingError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 text-xs text-destructive"
        >
          <span>{tc("query.error")}</span>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              void query.refetch()
            }}
          >
            {tc("query.retry")}
          </Button>
        </div>
      ) : (
        <div className="console-issue-detail-tag-list grid">
          {query.data.tags.slice(0, 4).map((tag) => {
            const top = tag.values[0]
            const percent =
              top === undefined || tag.total === 0 ? 0 : Math.round((top.count / tag.total) * 100)
            return (
              <button
                key={tag.key}
                type="button"
                className="console-issue-detail-tag-row cursor-pointer border-0 bg-transparent text-start text-xs"
                onClick={onShowAll}
              >
                <span className="font-medium text-foreground">{tag.key}</span>
                <Progress value={percent} />
                <span className="flex min-w-0 gap-1 whitespace-nowrap">
                  <span className="text-foreground">
                    {numberFormat(i18n.language, PERCENT_OPTIONS).format(percent / 100)}
                  </span>
                  <span className="truncate font-medium text-foreground">{top?.value ?? ""}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
      <button
        type="button"
        className="cursor-pointer border-0 bg-transparent text-start text-accent-foreground"
        onClick={onShowAll}
      >
        {t("detail.tags.viewAll")}
      </button>
    </section>
  )
}
