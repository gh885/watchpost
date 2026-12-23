import { useTranslation } from "react-i18next"

import { compact } from "#/shared/object.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { Label } from "@/components/ui/label.tsx"

export type ProjectKeyConfigPatch = {
  readonly publicKey: string
  readonly name?: string
  readonly enabled?: boolean
}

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
  const { t: tc } = useTranslation("common")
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) p.onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("keys.configure")}</DialogTitle>
          <DialogDescription>{t("keys.configureDescription")}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={p.onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton disabled={!p.canAdmin}>{tc("actions.save")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
