import {
  MAX_SAVED_VIEW_NAME_LENGTH,
  type ProjectId,
  type SavedIssueView,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { useCreateSavedView, useUpdateSavedView } from "#/domains/issues/queries.ts"
import type { IssuesSearch } from "#/domains/issues/search/params.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

export function SaveIssueViewDialog({
  search,
  projectId,
  existing,
  onClose,
}: {
  readonly search: IssuesSearch
  readonly projectId: ProjectId
  readonly existing?: SavedIssueView
  readonly onClose: () => void
}) {
  const { t } = useTranslation("issues")
  const create = useCreateSavedView(projectId)
  const update = useUpdateSavedView(projectId)
  const form = useAppForm({
    defaultValues: { name: existing?.name ?? "" },
    onSubmit: async ({ value }) => {
      try {
        const input = {
          name: value.name.trim(),
          query: search.query ?? "is:unresolved",
          sort: Option.fromUndefinedOr(search.sort),
          range: Option.fromUndefinedOr(search.range),
          environment: Option.fromUndefinedOr(search.environment),
          status: Option.fromUndefinedOr(search.status),
          view: Option.some(
            search.view === "errors" || search.view === "warnings"
              ? search.view
              : ("feed" as const),
          ),
          trend: Option.fromUndefinedOr(search.trend),
          start: search.range === "custom" ? Option.fromUndefinedOr(search.start) : Option.none(),
          end: search.range === "custom" ? Option.fromUndefinedOr(search.end) : Option.none(),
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
        <AppForm form={form} className="flex flex-col gap-4">
          <form.AppField
            name="name"
            validators={{
              onDynamic: ({ value }) =>
                value.trim().length > 0 && value.trim().length <= MAX_SAVED_VIEW_NAME_LENGTH
                  ? undefined
                  : t("views.nameInvalid", { max: MAX_SAVED_VIEW_NAME_LENGTH }),
            }}
          >
            {(field) => (
              <field.TextField label={t("views.name")} maxLength={MAX_SAVED_VIEW_NAME_LENGTH} />
            )}
          </form.AppField>
          {(create.isError || update.isError) && (
            <Alert variant="destructive">
              <AlertDescription>{t("views.saveError")}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("views.cancel")}
            </Button>
            <form.SubmitButton>{t("views.save")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
