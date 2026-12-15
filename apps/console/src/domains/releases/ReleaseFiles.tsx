import type { ReleaseFileChange } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { useReleaseFiles } from "#/domains/releases/queries.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { Badge, Skeleton } from "@/index.ts"

const CELL = "px-3 py-2 text-left text-sm font-normal align-top"
const CELL_MONO = "px-3 py-2 text-left font-mono text-xs"
const HEAD = "border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground"

export function ReleaseFilesPanel({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t } = useTranslation("releases")
  const files = useReleaseFiles(projectId, version)
  const changeLabel = (type: ReleaseFileChange["type"]): string => {
    if (type === "A") return t("detail.fileTypes.added")
    if (type === "D") return t("detail.fileTypes.deleted")
    return t("detail.fileTypes.modified")
  }

  if (files.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    )
  }
  if (files.isError) {
    return (
      <QueryState
        pending={false}
        error={files.error}
        onRetry={() => {
          void files.refetch()
        }}
      />
    )
  }
  if (files.data.files.length === 0) {
    return (
      <p className="rounded-md border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        {t("detail.files.empty")}
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <table className="w-full">
        <thead>
          <tr>
            <th className={HEAD}>{t("detail.files.file")}</th>
            <th className={HEAD}>{t("detail.files.change")}</th>
            <th className={HEAD}>{t("detail.files.commit")}</th>
            <th className={HEAD}>{t("detail.files.repository")}</th>
          </tr>
        </thead>
        <tbody>
          {files.data.files.map((file) => {
            const message = Option.getOrNull(file.commit_message)
            const [title] = (message ?? "").split("\n")
            return (
              <tr
                key={`${file.commit_id}:${file.filename}:${file.type}`}
                className="border-b last:border-b-0"
              >
                <td className={CELL_MONO}>{file.filename}</td>
                <td className={CELL}>
                  <Badge variant="outline">{changeLabel(file.type)}</Badge>
                </td>
                <td className={`${CELL} max-w-md`}>
                  <span className="min-w-0 truncate" title={message ?? file.commit_id}>
                    <code className="mr-2 text-xs text-muted-foreground">
                      {file.commit_id.slice(0, 7)}
                    </code>
                    {title === undefined || title === "" ? file.commit_id : title}
                  </span>
                </td>
                <td className={`${CELL} text-muted-foreground`}>{file.repository}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
