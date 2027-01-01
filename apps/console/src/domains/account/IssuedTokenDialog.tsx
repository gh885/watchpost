import { Redacted } from "effect"
import { useTranslation } from "react-i18next"

import { copyWithToast } from "#/shared/clipboard.ts"
import { CopyableInput } from "@/components/copyable-input.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

export function IssuedTokenDialog({
  token,
  onClose,
}: {
  readonly token: Redacted.Redacted | undefined
  readonly onClose: () => void
}) {
  const { t } = useTranslation("settings")
  const value = token === undefined ? "" : Redacted.value(token)
  return (
    <Dialog
      open={token !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("tokens.issued.title")}</DialogTitle>
        </DialogHeader>
        <Alert>
          <AlertDescription>{t("tokens.issued.warning")}</AlertDescription>
        </Alert>
        <CopyableInput
          value={value}
          copyLabel={t("tokens.issued.copy")}
          onCopy={() => {
            if (token !== undefined) {
              void copyWithToast(value, t("tokens.copied"), t("tokens.copyFailed"))
            }
          }}
        />
        <DialogFooter>
          <Button onClick={onClose}>{t("tokens.issued.confirm")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
