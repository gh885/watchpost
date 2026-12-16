import { Option } from "effect"
import { useTranslation } from "react-i18next"

import type { SavedIssueView } from "#/shared/api/client.ts"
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
  submitFormWithFocus,
  useAppForm,
} from "@/index.ts"

import { useCreateSavedView, useUpdateSavedView } from "./queries.ts"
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
  const userOption = Option.fromUndefinedOr(userId)
  const create = useCreateSavedView(userOption, projectId)
  const update = useUpdateSavedView(userOption, projectId)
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
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            submitFormWithFocus(e, () => form.handleSubmit())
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
            {(field) => <field.TextField label={t("views.name")} maxLength={120} />}
          </form.AppField>
          {(create.isError || update.isError) && (
            <Alert variant="destructive">
              <AlertDescription>{t("views.saveError")}</AlertDescription>
            </Alert>
          )}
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
