import type { ComponentProps, ComponentType, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { AppForm } from "@/components/form/form.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

export function FormDialog({
  title,
  description,
  form,
  onClose,
  submitLabel,
  cancelLabel,
  submitDisabled,
  contentClassName,
  children,
}: {
  readonly title: string
  readonly description?: string | undefined
  readonly form: ComponentProps<typeof AppForm>["form"] & {
    readonly SubmitButton: ComponentType<{
      readonly disabled?: boolean | undefined
      readonly children?: ReactNode
    }>
  }
  readonly onClose: () => void
  readonly submitLabel?: string | undefined
  readonly cancelLabel?: string | undefined
  readonly submitDisabled?: boolean | undefined
  readonly contentClassName?: string | undefined
  readonly children: ReactNode
}) {
  const { t } = useTranslation("common")
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className={contentClassName}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description !== undefined && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          {children}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {cancelLabel ?? t("actions.cancel")}
            </DialogClose>
            <form.SubmitButton disabled={submitDisabled}>
              {submitLabel ?? t("actions.save")}
            </form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
