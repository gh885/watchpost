import { useFormatForDisplay, useHotkeyRegistrations } from "@tanstack/react-hotkeys"
import { useTranslation } from "react-i18next"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

type ShortcutRow = {
  readonly id: string
  readonly name: string
  readonly keys: string
}

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation("nav")
  const registrations = useHotkeyRegistrations()
  const formatForDisplay = useFormatForDisplay()

  const groups = new Map<string, ShortcutRow[]>()
  for (const registration of registrations) {
    const name = registration.options.meta?.name
    if (name === undefined) continue
    const group = registration.options.meta?.group ?? t("shortcuts.groups.general")
    const rows = groups.get(group) ?? []
    rows.push({ id: registration.id, name, keys: formatForDisplay(registration.hotkey) })
    groups.set(group, rows)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
          <DialogDescription>{t("shortcuts.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-96 flex-col gap-4 overflow-y-auto">
          {[...groups.entries()].map(([group, rows]) => (
            <section key={group} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground uppercase">{group}</h3>
              <ul className="flex flex-col gap-1.5">
                {rows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-4">
                    <span className="text-sm text-foreground">{row.name}</span>
                    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border bg-muted px-1.5 font-mono text-xs text-muted-foreground">
                      {row.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
