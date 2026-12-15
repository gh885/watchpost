import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { relativeTime, shortDate } from "#/domains/releases/format.ts"
import { useReleaseCommits } from "#/domains/releases/queries.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { Skeleton } from "@/index.ts"

const CELL = "px-3 py-2 text-left text-sm font-normal align-top"
const CELL_MUTED = "px-3 py-2 text-left text-sm font-normal align-top text-muted-foreground"
const CELL_TIME =
  "px-3 py-2 text-left text-sm font-normal align-top whitespace-nowrap text-muted-foreground"
const HEAD = "border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground"

export function ReleaseCommitsPanel({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t, i18n } = useTranslation("releases")
  const commits = useReleaseCommits(projectId, version)

  if (commits.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    )
  }
  if (commits.isError) {
    return (
      <QueryState
        pending={false}
        error={commits.error}
        onRetry={() => {
          void commits.refetch()
        }}
      />
    )
  }
  if (commits.data.commits.length === 0) {
    return (
      <p className="rounded-md border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        {t("detail.commits.empty")}
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <table className="w-full">
        <thead>
          <tr>
            <th className={HEAD}>{t("detail.commits.commit")}</th>
            <th className={HEAD}>{t("detail.commits.repository")}</th>
            <th className={HEAD}>{t("detail.commits.author")}</th>
            <th className={HEAD}>{t("detail.commits.time")}</th>
          </tr>
        </thead>
        <tbody>
          {commits.data.commits.map((commit) => {
            const message = Option.getOrNull(commit.message)
            const [title, ...body] = (message ?? "").split("\n")
            const author = [
              Option.getOrNull(commit.author_name),
              Option.getOrNull(commit.author_email),
            ]
              .filter((part): part is string => part !== null && part !== "")
              .join(" ")
            return (
              <tr key={`${commit.repository}:${commit.id}`} className="border-b last:border-b-0">
                <td className={`${CELL} max-w-xl`}>
                  <div className="flex items-baseline gap-2">
                    <code className="shrink-0 text-xs text-muted-foreground">
                      {commit.id.slice(0, 7)}
                    </code>
                    <span className="min-w-0 truncate font-medium" title={message ?? commit.id}>
                      {title === undefined || title === "" ? commit.id : title}
                    </span>
                  </div>
                  {body.length > 0 ? (
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {body.join(" ").trim()}
                    </p>
                  ) : null}
                </td>
                <td className={CELL_MUTED}>{commit.repository}</td>
                <td className={CELL_MUTED}>{author === "" ? t("metrics.notAvailable") : author}</td>
                <td className={CELL_TIME}>
                  {Option.match(commit.committed_at, {
                    onNone: () => t("metrics.notAvailable"),
                    onSome: (seconds) => (
                      <span title={shortDate(seconds, i18n.language)}>
                        {relativeTime(seconds, i18n.language)}
                      </span>
                    ),
                  })}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
