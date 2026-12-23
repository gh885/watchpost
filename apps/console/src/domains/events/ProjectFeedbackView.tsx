import { useInfiniteQuery } from "@tanstack/react-query"
import type { FeedbackStatus, ProjectId } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { FeedbackList } from "#/domains/events/detail/FeedbackList.tsx"
import { feedbackQueries } from "#/domains/events/queries.ts"
import { compact } from "#/shared/object.ts"
import { QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Input } from "@/components/ui/input.tsx"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group.tsx"

type StatusFilter = "all" | FeedbackStatus

export function ProjectFeedbackView({
  projectId,
  environment,
  start,
  end,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly environment?: string | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("events")
  const [status, setStatus] = useState<StatusFilter>("unresolved")
  const [search, setSearch] = useState("")
  const trimmedSearch = search.trim()

  const query = useInfiniteQuery(
    feedbackQueries.list(
      projectId,
      compact({
        status: status === "all" ? undefined : status,
        environment,
        start,
        end,
        query: trimmedSearch === "" ? undefined : trimmedSearch,
      }),
    ),
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          value={[status]}
          onValueChange={([selected]) => {
            if (selected === "all" || selected === "unresolved" || selected === "resolved") {
              setStatus(selected)
            }
          }}
        >
          <ToggleGroupItem value="unresolved">{t("feedback.statusUnresolved")}</ToggleGroupItem>
          <ToggleGroupItem value="resolved">{t("feedback.statusResolved")}</ToggleGroupItem>
          <ToggleGroupItem value="all">{t("feedback.statusAll")}</ToggleGroupItem>
        </ToggleGroup>
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
          placeholder={t("feedback.searchPlaceholder")}
          className="max-w-sm"
        />
      </div>
      {query.isPending ? (
        <QueryPendingSkeleton />
      ) : query.isLoadingError ? (
        <QueryError
          onRetry={() => {
            void query.refetch()
          }}
        />
      ) : (
        <>
          <FeedbackList projectId={projectId} items={query.data} canWrite={canWrite} />
          {query.hasNextPage && (
            <div className="flex justify-center pt-1">
              <Button
                variant="outline"
                size="sm"
                disabled={query.isFetchingNextPage}
                onClick={() => {
                  void query.fetchNextPage()
                }}
              >
                {t("feedback.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
