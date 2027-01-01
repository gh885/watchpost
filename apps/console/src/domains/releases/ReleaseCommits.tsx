import { useQuery } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatShortDateTime } from "#/shared/format.ts"
import { TableCell, TableRow } from "@/components/ui/table.tsx"

import { commitAuthor, CommitHeading } from "./CommitHeading.tsx"
import { releaseQueries } from "./queries.ts"
import { ReleaseQueryTable } from "./ReleaseTableCard.tsx"

export function ReleaseCommitsPanel({
  projectId,
  version,
}: {
  readonly projectId: ProjectId | undefined
  readonly version: string
}) {
  const { t, i18n } = useTranslation("releases")
  const na = t("metrics.notAvailable")
  const commits = useQuery({
    ...releaseQueries.commits(projectId, version),
    select: (data) => data.commits,
  })
  return (
    <ReleaseQueryTable
      query={commits}
      emptyTitle={t("detail.commits.empty")}
      headers={[
        t("detail.commits.commit"),
        t("detail.commits.repository"),
        t("detail.commits.author"),
        t("detail.commits.time"),
      ]}
      renderRow={(commit) => (
        <TableRow key={`${commit.repository}:${commit.id}`}>
          <TableCell className="max-w-xl align-top whitespace-normal">
            <CommitHeading commit={commit} showBody />
          </TableCell>
          <TableCell data-tone="muted" className="align-top">
            {commit.repository}
          </TableCell>
          <TableCell data-tone="muted" className="align-top">
            {commitAuthor(commit) || na}
          </TableCell>
          <TableCell data-tone="muted" className="align-top">
            {Option.match(commit.committed_at, {
              onNone: () => na,
              onSome: (s) => (
                <span title={formatShortDateTime(s, i18n.language)}>
                  {formatRelativeTime(s, i18n.language, "short")}
                </span>
              ),
            })}
          </TableCell>
        </TableRow>
      )}
    />
  )
}
