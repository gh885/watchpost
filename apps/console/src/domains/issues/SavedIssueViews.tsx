import { Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { SavedIssueView } from "#/shared/api/client.ts"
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
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/index.ts"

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

type SavedViewDialog =
  | { readonly kind: "idle" }
  | { readonly kind: "edit"; readonly view: SavedIssueView }
  | { readonly kind: "delete"; readonly view: SavedIssueView }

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
  const [dialog, setDialog] = useState<SavedViewDialog>({ kind: "idle" })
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
      {dialog.kind === "delete" ? (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next && !remove.isPending) setDialog({ kind: "idle" })
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{t("views.deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("views.deleteDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            {remove.isError && remove.variables === dialog.view.id ? (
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
                  remove.mutate(dialog.view.id, {
                    onSuccess: () => {
                      setDialog({ kind: "idle" })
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
      {dialog.kind === "edit" ? (
        <SaveIssueViewDialog
          key={dialog.view.id}
          search={savedViewSearch(dialog.view)}
          existing={dialog.view}
          projectId={projectId}
          userId={userId}
          onClose={() => {
            setDialog({ kind: "idle" })
          }}
        />
      ) : null}
    </div>
  )
}
