import { IconDelete } from "@sentry/icons/delete"
import { IconUpload } from "@sentry/icons/upload"
import { useSuspenseInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { artifactQueries, useDeleteArtifactBundle } from "#/domains/projects/queries.ts"
import { parseSourceMapsSearch } from "#/domains/projects/search.ts"
import { BundleMetaList, DebugIdList } from "#/domains/projects/SourceMapMeta.tsx"
import { formatBytes, formatTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import { SettingsPage } from "#/shared/ui/SettingsCard.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/source-maps/")({
  validateSearch: parseSourceMapsSearch,
  loaderDeps: ({ search }) => ({ query: search.query }),
  loader: ({ context, params, deps }) =>
    context.queryClient.infiniteQuery(artifactQueries.list(params.projectId, deps.query)),
  head: pageHead("settings:sourceMaps.title"),
  component: ProjectSourceMapsRoute,
})

function ProjectSourceMapsRoute() {
  const { projectId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t, i18n } = useTranslation("settings")
  const [draft, setDraft] = useState(search.query ?? "")
  const bundles = useSuspenseInfiniteQuery(artifactQueries.list(projectId, search.query))
  const remove = useDeleteArtifactBundle(projectId)
  const [deleting, setDeleting] = useState<string | undefined>(undefined)

  const applyQuery = (query: string) =>
    void navigate({
      search: query === "" ? {} : { query },
    })

  return (
    <>
      <PageHeader title={t("sourceMaps.title")} />
      <SettingsPage>
        <p className="text-sm text-muted-foreground">{t("sourceMaps.description")}</p>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            applyQuery(draft)
          }}
        >
          <SearchInput
            value={draft}
            onChange={setDraft}
            placeholder={t("sourceMaps.filterPlaceholder")}
          />
        </form>

        {(() => {
          const uploaded = bundles.data.pages.flatMap((page) => page.bundles)
          if (uploaded.length === 0) {
            return (
              <section className="rounded-md border border-dashed p-8 text-center">
                <h2 className="text-base font-semibold">
                  {search.query === undefined
                    ? t("sourceMaps.emptyTitle")
                    : t("sourceMaps.emptySearchTitle")}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {search.query === undefined ? (
                    t("sourceMaps.emptyDescription")
                  ) : (
                    <button
                      type="button"
                      className="underline underline-offset-2"
                      onClick={() => {
                        applyQuery("")
                        setDraft("")
                      }}
                    >
                      {t("sourceMaps.clearSearch")}
                    </button>
                  )}
                </p>
              </section>
            )
          }
          return (
            <ul className="flex flex-col gap-4">
              {uploaded.map((bundle) => (
                <li
                  key={bundle.bundleId}
                  className="flex flex-col overflow-hidden rounded-md border bg-card"
                >
                  <header className="flex items-center justify-between gap-4 border-b px-4 py-2">
                    <Link
                      to="/settings/projects/$projectId/source-maps/$bundleId"
                      params={{ projectId, bundleId: bundle.bundleId }}
                      className="flex min-w-0 items-center gap-2 text-sm font-medium hover:underline"
                    >
                      <IconUpload aria-hidden="true" />
                      <span className="truncate">
                        {t("sourceMaps.uploadTitle", {
                          date: formatTime(bundle.dateUploaded / 1000, i18n.language),
                          count: bundle.fileCount,
                        })}
                      </span>
                    </Link>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => {
                        setDeleting(bundle.bundleId)
                      }}
                    >
                      <IconDelete aria-hidden="true" />
                      {t("sourceMaps.delete")}
                    </Button>
                  </header>
                  <BundleMetaList
                    className="px-4 py-3"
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
                              value: (
                                <Badge variant="outline">{t("sourceMaps.withoutDebugIds")}</Badge>
                              ),
                            },
                          ]),
                    ]}
                  />
                </li>
              ))}
            </ul>
          )
        })()}

        <LoadMoreButton query={bundles} label={t("sourceMaps.loadMore")} />
      </SettingsPage>

      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
        title={t("sourceMaps.deleteTitle")}
        description={t("sourceMaps.deleteDescription")}
        confirmLabel={t("sourceMaps.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting === undefined) return
          remove.mutate(
            deleting,
            mutationToast({
              success: t("sourceMaps.deleted"),
              error: t("sourceMaps.deleteFailed"),
              onSuccess: () => {
                setDeleting(undefined)
              },
            }),
          )
        }}
      />
    </>
  )
}
