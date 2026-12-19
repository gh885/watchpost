import { Link } from "@tanstack/react-router"
import type { SavedIssueView } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { QueryError } from "#/shared/query/feedback.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Skeleton,
} from "@/index.ts"

import { useDeleteSavedView, useSavedIssueViews } from "./queries.ts"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"
import { parseIssuesSearch, type IssuesSearch } from "./search.ts"

export const savedViewSearch = (view: SavedIssueView): IssuesSearch =>
  parseIssuesSearch({
    projectId: view.project_id,
    query: view.query,
    sort: Option.getOrUndefined(view.sort),
    range: Option.getOrUndefined(view.range),
    environment: Option.getOrUndefined(view.environment),
    status: Option.getOrUndefined(view.status),
    view: Option.getOrElse(view.view, () => "feed"),
    trend: Option.getOrUndefined(view.trend),
    start: Option.getOrUndefined(view.start),
    end: Option.getOrUndefined(view.end),
  })

type SavedViewDialog =
  | { readonly kind: "idle" }
  | { readonly kind: "edit" | "delete"; readonly view: SavedIssueView }

export function SavedIssueViews({ projectId }: { readonly projectId: string }) {
  const { t } = useTranslation("issues")
  const query = useSavedIssueViews(projectId)
  const remove = useDeleteSavedView(projectId)
  const [dialog, setDialog] = useState<SavedViewDialog>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
  }

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3 p-8">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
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
        <div role="alert" className="text-sm text-destructive">
          {t("views.deleteError")}
        </div>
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
          {...(remove.isError && remove.variables === dialog.view.id
            ? { error: t("views.deleteError") }
            : {})}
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
