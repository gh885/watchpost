import { IconDelete } from "@sentry/icons/delete"
import { IconSearch } from "@sentry/icons/search"
import { IconUpload } from "@sentry/icons/upload"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  formatBytes,
  useArtifactBundles,
  useDeleteArtifactBundle,
} from "#/domains/projects/source-maps.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Skeleton,
  toast,
} from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/source-maps/")({
  validateSearch: (search: Record<string, unknown>) =>
    typeof search.query === "string" && search.query !== "" ? { query: search.query } : {},
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:sourceMaps.title") }],
  }),
  component: ProjectSourceMapsRoute,
})

function ProjectSourceMapsRoute() {
  const { projectId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const [draft, setDraft] = useState(search.query ?? "")
  const bundles = useArtifactBundles(projectId, search.query)
  const remove = useDeleteArtifactBundle(projectId)
  const [deleting, setDeleting] = useState<string | undefined>(undefined)

  const applyQuery = (query: string) => {
    void navigate({
      to: "/settings/projects/$projectId/source-maps",
      params: { projectId },
      search: query === "" ? {} : { query },
    })
  }

  const uploaded = bundles.data?.pages.flatMap((page) => page.bundles) ?? []

  const showAll = () => {
    applyQuery("")
    setDraft("")
  }

  return (
    <>
      <PageHeader title={t("sourceMaps.title")} />
      <SettingsPage>
        <p className="text-sm text-muted-foreground">{t("sourceMaps.description")}</p>
        <InputGroup>
          <InputGroupAddon>
            <IconSearch aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            value={draft}
            aria-label={t("sourceMaps.filterPlaceholder")}
            placeholder={t("sourceMaps.filterPlaceholder")}
            onChange={(event) => {
              setDraft(event.currentTarget.value)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") applyQuery(draft)
            }}
          />
        </InputGroup>

        {bundles.isPending || bundles.isError ? (
          bundles.isPending ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <QueryState
              error={bundles.error}
              onRetry={() => {
                void bundles.refetch()
              }}
            />
          )
        ) : uploaded.length === 0 ? (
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
                <button type="button" className="underline underline-offset-2" onClick={showAll}>
                  {t("sourceMaps.clearSearch")}
                </button>
              )}
            </p>
          </section>
        ) : (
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
                <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
                  <div className="flex gap-6">
                    <dt className="w-40 shrink-0 text-muted-foreground">
                      {t("sourceMaps.uploadId")}
                    </dt>
                    <dd className="min-w-0 font-mono text-xs break-all">{bundle.bundleId}</dd>
                  </div>
                  <div className="flex gap-6">
                    <dt className="w-40 shrink-0 text-muted-foreground">
                      {t("sourceMaps.debugIds")}
                    </dt>
                    <dd className="flex min-w-0 flex-wrap gap-1">
                      {bundle.debugIds.length === 0 ? (
                        <span className="text-muted-foreground">{t("sourceMaps.noDebugIds")}</span>
                      ) : (
                        bundle.debugIds.map((debugId) => (
                          <code key={debugId} className="text-xs">
                            {debugId}
                          </code>
                        ))
                      )}
                    </dd>
                  </div>
                  <div className="flex gap-6">
                    <dt className="w-40 shrink-0 text-muted-foreground">{t("sourceMaps.size")}</dt>
                    <dd>{formatBytes(bundle.size)}</dd>
                  </div>
                  {bundle.hasDebugIds ? null : (
                    <div className="flex gap-6">
                      <dt className="w-40 shrink-0 text-muted-foreground">
                        {t("sourceMaps.status")}
                      </dt>
                      <dd>
                        <Badge variant="outline">{t("sourceMaps.withoutDebugIds")}</Badge>
                      </dd>
                    </div>
                  )}
                </dl>
              </li>
            ))}
          </ul>
        )}

        {bundles.hasNextPage ? (
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={bundles.isFetchingNextPage}
              onClick={() => {
                void bundles.fetchNextPage()
              }}
            >
              {t("sourceMaps.loadMore")}
            </Button>
          </div>
        ) : null}
      </SettingsPage>

      <AlertDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("sourceMaps.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("sourceMaps.deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting === undefined) return
                remove.mutate(deleting, {
                  onSuccess: () => {
                    setDeleting(undefined)
                    toast.add({ title: t("sourceMaps.deleted") })
                  },
                  onError: () => {
                    toast.add({ title: t("sourceMaps.deleteFailed") })
                  },
                })
              }}
            >
              {t("sourceMaps.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
