import { createFileRoute } from "@tanstack/react-router"
import type { ArtifactBundleFile } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatBytes, useArtifactBundle } from "#/domains/projects/source-maps.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"

export const Route = createFileRoute("/settings/projects/$projectId/source-maps/$bundleId")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:sourceMaps.title") }],
  }),
  component: ProjectSourceMapBundleRoute,
})

function ProjectSourceMapBundleRoute() {
  const { projectId, bundleId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const detail = useArtifactBundle(projectId, bundleId)
  const typeLabel = (type: ArtifactBundleFile["type"]): string => {
    if (type === "source_map") return t("sourceMaps.typeSourceMap")
    if (type === "minified_source" || type === "minified_source_indexed")
      return t("sourceMaps.typeMinified")
    if (type === "source") return t("sourceMaps.typeSource")
    return t("sourceMaps.typeIndexedRamBundle")
  }

  return (
    <>
      <PageHeader crumbs={[t("sourceMaps.title")]} title={bundleId} />
      <SettingsPage>
        {detail.isPending || detail.isError ? (
          <QueryState
            pending={detail.isPending}
            error={detail.isError ? detail.error : undefined}
            emptyTitle={t("sourceMaps.notFound")}
            onRetry={() => {
              void detail.refetch()
            }}
          />
        ) : (
          <>
            <header className="flex flex-col gap-1">
              <h2 className="font-mono text-sm break-all">{detail.data.bundle.bundleId}</h2>
              <p className="text-xs text-muted-foreground">
                {t("sourceMaps.uploadTitle", {
                  date: formatTime(detail.data.bundle.dateUploaded / 1000, i18n.language),
                  count: detail.data.bundle.fileCount,
                })}
              </p>
            </header>
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex gap-6">
                <dt className="w-40 shrink-0 text-muted-foreground">
                  {t("sourceMaps.uploadedAt")}
                </dt>
                <dd>{formatTime(detail.data.bundle.dateUploaded / 1000, i18n.language)}</dd>
              </div>
              <div className="flex gap-6">
                <dt className="w-40 shrink-0 text-muted-foreground">{t("sourceMaps.expiresAt")}</dt>
                <dd>{formatTime(detail.data.bundle.expiresAt / 1000, i18n.language)}</dd>
              </div>
              <div className="flex gap-6">
                <dt className="w-40 shrink-0 text-muted-foreground">{t("sourceMaps.size")}</dt>
                <dd>{formatBytes(detail.data.bundle.size)}</dd>
              </div>
              <div className="flex gap-6">
                <dt className="w-40 shrink-0 text-muted-foreground">{t("sourceMaps.debugIds")}</dt>
                <dd className="flex min-w-0 flex-wrap gap-1">
                  {detail.data.bundle.debugIds.length === 0 ? (
                    <span className="text-muted-foreground">{t("sourceMaps.noDebugIds")}</span>
                  ) : (
                    detail.data.bundle.debugIds.map((debugId) => (
                      <code key={debugId} className="text-xs">
                        {debugId}
                      </code>
                    ))
                  )}
                </dd>
              </div>
            </dl>

            <section className="overflow-hidden rounded-md border bg-card">
              <header className="grid grid-cols-3 items-center gap-4 border-b px-4 py-2 text-xs font-medium text-muted-foreground uppercase">
                <span>{t("sourceMaps.filePath")}</span>
                <span>{t("sourceMaps.fileType")}</span>
                <span className="text-right">{t("sourceMaps.fileSize")}</span>
              </header>
              {detail.data.files.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">
                  {t("sourceMaps.emptyFiles")}
                </p>
              ) : (
                <ul>
                  {detail.data.files.map((file) => (
                    <li
                      key={file.path}
                      className="grid grid-cols-3 items-start gap-4 border-b px-4 py-2 last:border-b-0"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate font-mono text-xs">{file.url}</span>
                        <span className="truncate text-xs text-muted-foreground">{file.path}</span>
                        {file.debugId._tag === "Some" ? (
                          <span className="text-xs text-muted-foreground">
                            {t("sourceMaps.debugId")}: {file.debugId.value}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs">{typeLabel(file.type)}</span>
                      <span className="text-right text-xs tabular-nums">
                        {formatBytes(file.size)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </SettingsPage>
    </>
  )
}
