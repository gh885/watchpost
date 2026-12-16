import type { ReleaseFileChange } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { Badge } from "@/index.ts"

import { firstLine } from "./format.ts"
import { useReleaseFiles } from "./queries.ts"
import { RELEASE_CELL_TOP, RELEASE_CELL_TOP_MUTED, ReleaseQueryTable } from "./ReleaseTableCard.tsx"

export function ReleaseFilesPanel({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t } = useTranslation("releases")
  const fileTypes: Record<ReleaseFileChange["type"], string> = {
    A: t("detail.fileTypes.added"),
    D: t("detail.fileTypes.deleted"),
    M: t("detail.fileTypes.modified"),
  }
  return (
    <ReleaseQueryTable
      query={useReleaseFiles(projectId, version)}
      select={(data) => data.files}
      emptyTitle={t("detail.files.empty")}
      headers={[
        t("detail.files.file"),
        t("detail.files.change"),
        t("detail.files.commit"),
        t("detail.files.repository"),
      ]}
      renderRow={(file) => {
        const message = Option.getOrNull(file.commit_message)
        return (
          <tr
            key={`${file.commit_id}:${file.filename}:${file.type}`}
            className="border-b last:border-b-0"
          >
            <td className="px-3 py-2 text-left font-mono text-xs">{file.filename}</td>
            <td className={RELEASE_CELL_TOP}>
              <Badge variant="outline">{fileTypes[file.type]}</Badge>
            </td>
            <td className={`${RELEASE_CELL_TOP} max-w-md`}>
              <span className="min-w-0 truncate" title={message ?? file.commit_id}>
                <code className="mr-2 text-xs text-muted-foreground">
                  {file.commit_id.slice(0, 7)}
                </code>
                {firstLine(message, file.commit_id)}
              </span>
            </td>
            <td className={RELEASE_CELL_TOP_MUTED}>{file.repository}</td>
          </tr>
        )
      }}
    />
  )
}
