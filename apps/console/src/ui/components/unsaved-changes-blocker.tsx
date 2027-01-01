import { useBlocker } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { ConfirmDialog } from "./confirm-dialog.tsx"

export function UnsavedChangesBlocker({ when }: { readonly when: boolean }) {
  const { t } = useTranslation("common")
  const blocker = useBlocker({
    shouldBlockFn: () => when,
    enableBeforeUnload: () => when,
    withResolver: true,
  })

  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.status === "blocked") blocker.reset()
      }}
      title={t("unsavedChanges.title")}
      description={t("unsavedChanges.description")}
      confirmLabel={t("unsavedChanges.leave")}
      onConfirm={() => {
        if (blocker.status === "blocked") blocker.proceed()
      }}
    />
  )
}
