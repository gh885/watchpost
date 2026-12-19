import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router"
import type { ArtifactBundleFile } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { artifactQueries, formatBytes, useArtifactBundle } from "#/domains/projects/source-maps.ts"
import { BundleMetaList, DebugIdList } from "#/domains/projects/SourceMapMeta.tsx"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryError } from "#/shared/query/feedback.tsx"

export const Route = createFileRoute("/settings/projects/$projectId/source-maps/$bundleId")({
  loader: ({ context, params }) =>
    context.queryClient.query(artifactQueries.detail(params.projectId, params.bundleId)),
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:sourceMaps.title") }],
  }),
  errorComponent: SourceMapBundleError,
  component: ProjectSourceMapBundleRoute,
})

function SourceMapBundleError({ reset }: ErrorComponentProps) {
  const { bundleId } = Route.useParams()
  const { t } = useTranslation("settings")
  const router = useRouter()
  return (
    <>
      <PageHeader crumbs={[t("sourceMaps.title")]} title={bundleId} />
      <SettingsPage>
        <QueryError
          title={t("sourceMaps.notFound")}
          onRetry={() => {
            reset()
            void router.invalidate()
          }}
        />
      </SettingsPage>
    </>
  )
}

function ProjectSourceMapBundleRoute() {
  const { projectId, bundleId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const {
    data: { bundle, files },
  } = useArtifactBundle(projectId, bundleId)
  const typeLabel = (type: ArtifactBundleFile["type"]) =>
    type === "source_map"
      ? t("sourceMaps.typeSourceMap")
      : type === "minified_source" || type === "minified_source_indexed"
        ? t("sourceMaps.typeMinified")
        : type === "source"
          ? t("sourceMaps.typeSource")
          : t("sourceMaps.typeIndexedRamBundle")

  return (
    <>
      <PageHeader crumbs={[t("sourceMaps.title")]} title={bundleId} />
      <SettingsPage>
        <header className="flex flex-col gap-1">
          <h2 className="font-mono text-sm break-all">{bundle.bundleId}</h2>
          <p className="text-xs text-muted-foreground">
            {t("sourceMaps.uploadTitle", {
              date: formatTime(bundle.dateUploaded / 1000, i18n.language),
              count: bundle.fileCount,
            })}
          </p>
        </header>
        <BundleMetaList
          rows={[
            {
              label: t("sourceMaps.uploadedAt"),
              value: formatTime(bundle.dateUploaded / 1000, i18n.language),
            },
            {
              label: t("sourceMaps.expiresAt"),
              value: formatTime(bundle.expiresAt / 1000, i18n.language),
            },
            { label: t("sourceMaps.size"), value: formatBytes(bundle.size) },
            {
              label: t("sourceMaps.debugIds"),
              value: <DebugIdList debugIds={bundle.debugIds} />,
              className: "flex min-w-0 flex-wrap gap-1",
            },
          ]}
        />
        <section className="overflow-hidden rounded-md border bg-card">
          <header className="grid grid-cols-3 items-center gap-4 border-b px-4 py-2 text-xs font-medium text-muted-foreground uppercase">
            <span>{t("sourceMaps.filePath")}</span>
            <span>{t("sourceMaps.fileType")}</span>
            <span className="text-right">{t("sourceMaps.fileSize")}</span>
          </header>
          {files.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{t("sourceMaps.emptyFiles")}</p>
          ) : (
            <ul>
              {files.map((file) => (
                <li
                  key={file.path}
                  className="grid grid-cols-3 items-start gap-4 border-b px-4 py-2 last:border-b-0"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-mono text-xs">{file.url}</span>
                    <span className="truncate text-xs text-muted-foreground">{file.path}</span>
                    {file.debugId._tag === "Some" && (
                      <span className="text-xs text-muted-foreground">
                        {t("sourceMaps.debugId")}: {file.debugId.value}
                      </span>
                    )}
                  </div>
                  <span className="text-xs">{typeLabel(file.type)}</span>
                  <span className="text-right text-xs tabular-nums">{formatBytes(file.size)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </SettingsPage>
    </>
  )
}
