import { useSuspenseInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { artifactQueries, useDeleteArtifactBundle } from "#/domains/projects/queries.ts"
import { parseSourceMapsSearch } from "#/domains/projects/search.ts"
import { SourceMapBundleCard } from "#/domains/projects/SourceMapBundleCard.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import { SettingsPage } from "@/components/settings-card.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty.tsx"
import { VirtualList } from "@/components/virtual/virtual-list.tsx"

const SOURCE_MAP_CARD_ESTIMATE = 220
const SOURCE_MAP_CARD_GAP = 16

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
  const { t } = useTranslation("settings")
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
              <div className="rounded-lg border border-dashed">
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>
                      {search.query === undefined
                        ? t("sourceMaps.emptyTitle")
                        : t("sourceMaps.emptySearchTitle")}
                    </EmptyTitle>
                    {search.query === undefined && (
                      <EmptyDescription>{t("sourceMaps.emptyDescription")}</EmptyDescription>
                    )}
                  </EmptyHeader>
                  {search.query !== undefined && (
                    <EmptyContent>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          applyQuery("")
                          setDraft("")
                        }}
                      >
                        {t("sourceMaps.clearSearch")}
                      </Button>
                    </EmptyContent>
                  )}
                </Empty>
              </div>
            )
          }
          return (
            <VirtualList
              items={uploaded}
              getKey={(bundle) => bundle.bundleId}
              estimateSize={() => SOURCE_MAP_CARD_ESTIMATE}
              gap={SOURCE_MAP_CARD_GAP}
              renderItem={(bundle) => (
                <SourceMapBundleCard
                  projectId={projectId}
                  bundle={bundle}
                  disabled={remove.isPending}
                  onDelete={setDeleting}
                />
              )}
            />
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
