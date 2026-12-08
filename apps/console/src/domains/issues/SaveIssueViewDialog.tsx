import { useTranslation } from "react-i18next"
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useAppForm,
} from "@watchpost/ui"

import { useCreateSavedView, useUpdateSavedView } from "./queries.ts"
import type { SavedIssueView } from "#/shared/api/client.ts"
import type { IssuesSearch } from "./search.ts"

export function SaveIssueViewDialog({
  search,
  projectId,
  userId,
  existing,
  onClose,
}: {
  readonly search: IssuesSearch
  readonly projectId: string
  readonly userId: string | undefined
  readonly existing?: SavedIssueView
  readonly onClose: () => void
}) {
  const { t } = useTranslation("issues")
  const create = useCreateSavedView(userId, projectId)
  const update = useUpdateSavedView(userId, projectId)
  const form = useAppForm({
    defaultValues: { name: existing?.name ?? "" },
    onSubmit: async ({ value }) => {
      try {
        const input = {
          name: value.name.trim(),
          query: search.query ?? "is:unresolved",
          sort: search.sort,
          range: search.range,
          environment: search.environment,
          status: search.status,
          view:
            search.view === "errors" || search.view === "warnings"
              ? search.view
              : ("feed" as const),
          trend: search.trend,
          start: search.range === "custom" ? search.start : undefined,
          end: search.range === "custom" ? search.end : undefined,
        }
        if (existing) await update.mutateAsync({ viewId: existing.id, input })
        else await create.mutateAsync(input)
        onClose()
      } catch {
        return
      }
    },
  })
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{existing ? t("views.edit") : t("feed.saveAs")}</DialogTitle>
          <DialogDescription>{t("views.privateDescription")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.AppField
            name="name"
            validators={{
              onChange: ({ value }) =>
                value.trim().length > 0 && value.trim().length <= 120
                  ? undefined
                  : t("views.nameInvalid"),
            }}
          >
            {(field) => <field.TextField label={t("views.name")} autoFocus maxLength={120} />}
          </form.AppField>
          {create.isError || update.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{t("views.saveError")}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t("views.cancel")}
            </Button>
            <form.AppForm>
              <form.SubmitButton>{t("views.save")}</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
