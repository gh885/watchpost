import type { UpdateProjectKeyArgs } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { compact } from "#/shared/object.ts"
import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import { Label } from "@/components/ui/label.tsx"

export type ProjectKeyConfigPatch = Pick<UpdateProjectKeyArgs["params"], "publicKey"> &
  UpdateProjectKeyArgs["payload"]

export function ProjectKeyConfigDialog(p: {
  readonly projectKey: {
    readonly publicKey: string
    readonly name: string
    readonly enabled: boolean
  }
  readonly canAdmin: boolean
  readonly onClose: () => void
  readonly onSubmit: (patch: ProjectKeyConfigPatch) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const form = useAppForm({
    defaultValues: {
      name: p.projectKey.name,
      enabled: p.projectKey.enabled,
    },
    onSubmit: async ({ value }) => {
      await p.onSubmit(
        compact({
          publicKey: p.projectKey.publicKey,
          name: value.name === p.projectKey.name ? undefined : value.name,
          enabled: value.enabled === p.projectKey.enabled ? undefined : value.enabled,
        }),
      )
    },
  })

  return (
    <FormDialog
      title={t("keys.configure")}
      description={t("keys.configureDescription")}
      form={form}
      onClose={p.onClose}
      submitDisabled={!p.canAdmin}
    >
      <form.AppField name="name">
        {(field) => <field.TextField label={t("keys.name.label")} disabled={!p.canAdmin} />}
      </form.AppField>
      <form.AppField name="enabled">
        {(field) => (
          <field.SwitchField
            label={t("keys.enabledLabel")}
            description={t("keys.enabledDescription")}
            disabled={!p.canAdmin}
          />
        )}
      </form.AppField>
      <div className="flex flex-col gap-1">
        <Label>{t("keys.publicKey")}</Label>
        <span className="font-mono text-xs break-all text-muted-foreground">
          {p.projectKey.publicKey}
        </span>
      </div>
    </FormDialog>
  )
}
