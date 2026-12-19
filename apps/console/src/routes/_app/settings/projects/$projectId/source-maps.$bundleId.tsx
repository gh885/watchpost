import { createFileRoute, Link } from "@tanstack/react-router"
import type { ArtifactBundleFile } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { artifactQueries, useArtifactBundle } from "#/domains/projects/queries.ts"
import { BundleMetaList, DebugIdList, formatBytes } from "#/domains/projects/SourceMapMeta.tsx"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle, queryOrNotFound } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { buttonVariants } from "@/index.ts"

export const Route = createFileRoute("/_app/settings/projects/$projectId/source-maps/$bundleId")({
  loader: ({ context, params }) =>
    queryOrNotFound(
      context.queryClient.query(artifactQueries.detail(params.projectId, params.bundleId)),
    ),
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(match.context.i18n, match.context.i18n.t("settings:sourceMaps.title")) },
    ],
  }),
  notFoundComponent: SourceMapBundleNotFound,
  component: ProjectSourceMapBundleRoute,
})

function SourceMapBundleNotFound() {
  const { projectId, bundleId } = Route.useParams()
  const { t } = useTranslation("settings")
  const { t: ta } = useTranslation("app")
  return (
    <>
      <PageHeader crumbs={[t("sourceMaps.title")]} title={bundleId} />
      <div className="flex min-h-0 flex-1 flex-col items-start gap-3 p-6">
        <p className="text-xs text-muted-foreground">{ta("notFound.code")}</p>
        <h2 className="text-lg">{t("sourceMaps.notFound")}</h2>
        <Link
          to="/settings/projects/$projectId/source-maps"
          params={{ projectId }}
          className={buttonVariants({ size: "sm" })}
        >
          {t("sourceMaps.title")}
        </Link>
      </div>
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
