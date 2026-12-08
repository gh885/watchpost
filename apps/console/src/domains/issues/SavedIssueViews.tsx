import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Option } from "effect"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@watchpost/ui"

import { QueryState } from "#/shared/query/QueryState.tsx"
import type { SavedIssueView } from "#/shared/api/client.ts"
import { useDeleteSavedView, useSavedIssueViews } from "./queries.ts"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"
import { parseIssuesSearch, type IssuesSearch } from "./search.ts"

export function savedViewSearch(view: SavedIssueView): IssuesSearch {
  return parseIssuesSearch({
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
}

export function SavedIssueViews({
  userId,
  projectId,
}: {
  readonly userId: string | undefined
  readonly projectId: string
}) {
  const { t } = useTranslation("issues")
  const query = useSavedIssueViews(Option.fromUndefinedOr(userId), projectId)
  const remove = useDeleteSavedView(Option.fromUndefinedOr(userId), projectId)
  const [editing, setEditing] = useState<SavedIssueView | null>(null)
  const [deletingView, setDeletingView] = useState<SavedIssueView | null>(null)
  if (query.isPending) return <QueryState pending />
  if (query.isError)
    return (
      <QueryState
        error={query.error}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  if (!query.data.views.length)
    return (
      <QueryState emptyTitle={t("views.empty")} emptyDescription={t("views.privateDescription")} />
    )
  return (
    <div className="flex flex-col gap-3">
      {remove.isError ? (
        <div role="alert" className="text-sm text-destructive">
          {t("views.deleteError")}
        </div>
      ) : null}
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
                    setEditing(view)
                  }}
                >
                  {t("views.edit")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDeletingView(view)
                  }}
                >
                  {t("views.delete")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
      {deletingView ? (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next && !remove.isPending) setDeletingView(null)
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{t("views.deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("views.deleteDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            {remove.isError && remove.variables === deletingView.id ? (
              <p role="alert" className="text-sm text-destructive">
                {t("views.deleteError")}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel variant="outline" size="default" disabled={remove.isPending}>
                {t("views.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate(deletingView.id, {
                    onSuccess: () => {
                      setDeletingView(null)
                    },
                  })
                }}
              >
                {t("views.confirmDelete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
      {editing ? (
        <SaveIssueViewDialog
          key={editing.id}
          search={savedViewSearch(editing)}
          existing={editing}
          projectId={projectId}
          userId={userId}
          onClose={() => {
            setEditing(null)
          }}
        />
      ) : null}
    </div>
  )
}
