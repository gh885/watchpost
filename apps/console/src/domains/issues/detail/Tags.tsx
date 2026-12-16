import { useQuery } from "@tanstack/react-query"
import type { Option } from "effect"
import { useTranslation } from "react-i18next"

import { issueTagsQueryOptions } from "#/domains/issues/queries.ts"
import { Progress } from "@/index.ts"

export function IssueTagsPanel({
  userId,
  projectId,
  issueId,
  environment,
  start,
  end,
  onShowAll,
}: {
  readonly userId: Option.Option<string>
  readonly projectId: string
  readonly issueId: string
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly onShowAll: () => void
}) {
  const { t } = useTranslation("issues")
  const query = useQuery(
    issueTagsQueryOptions(userId, projectId, issueId, {
      environment,
      start,
      end,
      key: undefined,
      search: undefined,
      sort: "-count",
      offset: 0,
    }),
  )
  return (
    <section
      className="flex w-87 shrink-0 flex-col justify-center gap-1 rounded-md border bg-background px-3 py-1.5"
      aria-label={t("detail.tags.label")}
    >
      <div className="console-issue-detail-tag-list grid">
        {(query.data?.tags ?? []).slice(0, 4).map((tag) => {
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
                <span className="text-foreground">{percent}%</span>
                <span className="truncate font-medium text-foreground">{top?.value ?? ""}</span>
              </span>
            </button>
          )
        })}
      </div>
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
