import {
  MAX_SAVED_VIEW_NAME_LENGTH,
  type ProjectId,
  type SavedIssueView,
} from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"

import { useCreateSavedView, useUpdateSavedView } from "#/domains/issues/queries.ts"
import type { IssuesSearch } from "#/domains/issues/search/params.ts"
import { localizedStandardSchema, trimmedFilteredStringSchema } from "#/shared/schema.ts"
import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"

const savedViewNameSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0 || value.length > MAX_SAVED_VIEW_NAME_LENGTH ? "nameInvalid" : true,
)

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
      const name = Schema.decodeOption(savedViewNameSchema)(value.name)
      if (Option.isNone(name)) return
      try {
        const input = {
          name: name.value,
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
    <FormDialog
      title={existing ? t("views.edit") : t("feed.saveAs")}
      description={t("views.privateDescription")}
      form={form}
      onClose={onClose}
      cancelLabel={t("views.cancel")}
      submitLabel={t("views.save")}
    >
      <form.AppField
        name="name"
        validators={{
          onDynamic: localizedStandardSchema(savedViewNameSchema, () =>
            t("views.nameInvalid", { max: MAX_SAVED_VIEW_NAME_LENGTH }),
          ),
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
    </FormDialog>
  )
}
