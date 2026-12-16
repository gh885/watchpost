import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatShortDate } from "#/shared/lib/time.ts"

import { CommitHeading } from "./CommitHeading.tsx"
import { commitAuthor } from "./format.ts"
import { useReleaseCommits } from "./queries.ts"
import { RELEASE_CELL_TOP, RELEASE_CELL_TOP_MUTED, ReleaseQueryTable } from "./ReleaseTableCard.tsx"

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
        <tr key={`${commit.repository}:${commit.id}`} className="border-b last:border-b-0">
          <td className={`${RELEASE_CELL_TOP} max-w-xl`}>
            <CommitHeading commit={commit} showBody />
          </td>
          <td className={RELEASE_CELL_TOP_MUTED}>{commit.repository}</td>
          <td className={RELEASE_CELL_TOP_MUTED}>{commitAuthor(commit) || na}</td>
          <td className={`${RELEASE_CELL_TOP_MUTED} whitespace-nowrap`}>
            {Option.match(commit.committed_at, {
              onNone: () => na,
              onSome: (s) => (
                <span title={formatShortDate(s, i18n.language)}>
                  {formatRelativeTime(s, i18n.language, "short")}
                </span>
              ),
            })}
          </td>
        </tr>
      )}
    />
  )
}
