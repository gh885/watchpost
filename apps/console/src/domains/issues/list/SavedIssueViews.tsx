import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { ProjectId, SavedIssueView } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { issueQueries, useDeleteSavedView } from "#/domains/issues/queries.ts"
import { savedViewSearch } from "#/domains/issues/search/params.ts"
import { QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"

type SavedViewDialog =
  | { readonly kind: "idle" }
  | { readonly kind: "edit" | "delete"; readonly view: SavedIssueView }

export function SavedIssueViews({ projectId }: { readonly projectId: ProjectId }) {
  const { t } = useTranslation("issues")
  const query = useQuery(issueQueries.views(projectId))
  const remove = useDeleteSavedView(projectId)
  const [dialog, setDialog] = useState<SavedViewDialog>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
  }

  if (query.isPending) {
    return <QueryPendingSkeleton />
  }
  if (query.isLoadingError) {
    return (
      <QueryError
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }
  if (query.data.views.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("views.empty")}</EmptyTitle>
          <EmptyDescription>{t("views.privateDescription")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {remove.isError && (
        <Alert variant="destructive">
          <AlertDescription>{t("views.deleteError")}</AlertDescription>
        </Alert>
      )}
      {query.data.views.map((view) => (
        <Card key={view.id}>
          <CardHeader>
            <CardTitle>
              <Link to="/issues" search={savedViewSearch(view)}>
                {view.name}
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <code className="text-sm text-muted-foreground">{view.query}</code>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDialog({ kind: "edit", view })
                  }}
                >
                  {t("views.edit")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDialog({ kind: "delete", view })
                  }}
                >
                  {t("views.delete")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
      {dialog.kind === "delete" && (
        <ConfirmDialog
          open
          size="sm"
          destructive
          title={t("views.deleteTitle")}
          description={t("views.deleteDescription")}
          cancelLabel={t("views.cancel")}
          confirmLabel={t("views.confirmDelete")}
          pending={remove.isPending}
          error={
            remove.isError && remove.variables === dialog.view.id
              ? t("views.deleteError")
              : undefined
          }
          onOpenChange={(next) => {
            if (!next && !remove.isPending) close()
          }}
          onConfirm={() => {
            remove.mutate(dialog.view.id, { onSuccess: close })
          }}
        />
      )}
      {dialog.kind === "edit" && (
        <SaveIssueViewDialog
          key={dialog.view.id}
          search={savedViewSearch(dialog.view)}
          existing={dialog.view}
          projectId={projectId}
          onClose={close}
        />
      )}
    </div>
  )
}
