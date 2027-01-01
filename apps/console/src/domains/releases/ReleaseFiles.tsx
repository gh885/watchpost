import { useQuery } from "@tanstack/react-query"
import type { ProjectId, ReleaseFileChange } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge.tsx"
import { TableCell, TableRow } from "@/components/ui/table.tsx"

import { releaseQueries } from "./queries.ts"
import { ReleaseQueryTable } from "./ReleaseTableCard.tsx"

export function ReleaseFilesPanel({
  projectId,
  version,
}: {
  readonly projectId: ProjectId | undefined
  readonly version: string
}) {
  const { t } = useTranslation("releases")
  const fileTypeLabel = (type: ReleaseFileChange["type"]): string => {
    switch (type) {
      case "A":
        return t("detail.fileTypes.added")
      case "D":
        return t("detail.fileTypes.deleted")
      case "M":
        return t("detail.fileTypes.modified")
      default:
        return type satisfies never
    }
  }
  const files = useQuery({
    ...releaseQueries.files(projectId, version),
    select: (data) => data.files,
  })
  return (
    <ReleaseQueryTable
      query={files}
      emptyTitle={t("detail.files.empty")}
      headers={[
        t("detail.files.file"),
        t("detail.files.change"),
        t("detail.files.commit"),
        t("detail.files.repository"),
      ]}
      renderRow={(file) => {
        const message = Option.getOrNull(file.commit_message)
        const title = message?.split("\n")[0]
        return (
          <TableRow key={`${file.commit_id}:${file.filename}:${file.type}`}>
            <TableCell className="align-top font-mono text-xs">{file.filename}</TableCell>
            <TableCell className="align-top">
              <Badge variant="outline">{fileTypeLabel(file.type)}</Badge>
            </TableCell>
            <TableCell className="max-w-md truncate align-top" title={message ?? file.commit_id}>
              <code className="mr-2 text-xs text-muted-foreground">
                {file.commit_id.slice(0, 7)}
              </code>
              {title === undefined || title === "" ? file.commit_id : title}
            </TableCell>
            <TableCell data-tone="muted" className="align-top">
              {file.repository}
            </TableCell>
          </TableRow>
        )
      }}
    />
  )
}
