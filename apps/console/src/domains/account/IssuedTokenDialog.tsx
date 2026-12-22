import { useTranslation } from "react-i18next"

import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { CopyableInput } from "#/shared/ui/CopyableInput.tsx"
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/index.ts"

export function IssuedTokenDialog({
  token,
  onClose,
}: {
  readonly token: string | undefined
  readonly onClose: () => void
}) {
  const { t } = useTranslation("settings")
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
          value={token ?? ""}
          copyLabel={t("tokens.issued.copy")}
          onCopy={() => {
            if (token !== undefined) {
              void copyWithToast(token, t("tokens.copied"), t("tokens.copyFailed"))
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
