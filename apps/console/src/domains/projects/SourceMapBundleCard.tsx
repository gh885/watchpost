import { IconDelete } from "@sentry/icons/delete"
import { IconUpload } from "@sentry/icons/upload"
import { Link } from "@tanstack/react-router"
import type { ArtifactBundle, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { BundleMetaList, DebugIdList } from "#/domains/projects/SourceMapMeta.tsx"
import { formatBytes, formatTime } from "#/shared/format.ts"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"

export function SourceMapBundleCard({
  projectId,
  bundle,
  disabled,
  onDelete,
}: {
  readonly projectId: ProjectId
  readonly bundle: ArtifactBundle
  readonly disabled: boolean
  readonly onDelete: (bundleId: string) => void
}) {
  const { t, i18n } = useTranslation("settings")
  return (
    <Card size="sm">
      <CardHeader className="items-center">
        <CardTitle className="min-w-0 text-sm">
          <Link
            to="/settings/projects/$projectId/source-maps/$bundleId"
            params={{ projectId, bundleId: bundle.bundleId }}
            className="flex min-w-0 items-center gap-2 hover:underline"
          >
            <IconUpload aria-hidden="true" />
            <span className="truncate">
              {t("sourceMaps.uploadTitle", {
                date: formatTime(bundle.dateUploaded / 1000, i18n.language),
                count: bundle.fileCount,
              })}
            </span>
          </Link>
        </CardTitle>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onDelete(bundle.bundleId)
            }}
          >
            <IconDelete aria-hidden="true" />
            {t("sourceMaps.delete")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="py-3">
        <BundleMetaList
          rows={[
            {
              label: t("sourceMaps.uploadId"),
              value: bundle.bundleId,
              className: "min-w-0 font-mono text-xs break-all",
            },
            {
              label: t("sourceMaps.debugIds"),
              value: <DebugIdList debugIds={bundle.debugIds} />,
              className: "flex min-w-0 flex-wrap gap-1",
            },
            { label: t("sourceMaps.size"), value: formatBytes(bundle.size) },
            ...(bundle.hasDebugIds
              ? []
              : [
                  {
                    label: t("sourceMaps.status"),
                    value: <Badge variant="outline">{t("sourceMaps.withoutDebugIds")}</Badge>,
                  },
                ]),
          ]}
        />
      </CardContent>
    </Card>
  )
}
