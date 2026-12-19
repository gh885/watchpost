import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatShortDate } from "#/shared/lib/time.ts"
import { TableCell, TableRow } from "@/index.ts"

import { CommitHeading } from "./CommitHeading.tsx"
import { commitAuthor } from "./format.ts"
import { useReleaseCommits } from "./queries.ts"
import { ReleaseQueryTable } from "./ReleaseTableCard.tsx"

export function ReleaseCommitsPanel({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t, i18n } = useTranslation("releases")
  const na = t("metrics.notAvailable")
  return (
    <ReleaseQueryTable
      query={useReleaseCommits(projectId, version)}
      select={(data) => data.commits}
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
                <span title={formatShortDate(s, i18n.language)}>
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
