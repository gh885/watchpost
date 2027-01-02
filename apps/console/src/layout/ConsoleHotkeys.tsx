import { useHotkeys, type HotkeySequence } from "@tanstack/react-hotkeys"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useSidebar } from "@/components/ui/sidebar.tsx"

import { focusSearchInput } from "./focus-search.ts"
import { ShortcutsDialog } from "./ShortcutsDialog.tsx"

export function ConsoleHotkeys() {
  const { t } = useTranslation("nav")
  const navigate = useNavigate()
  const { toggleSidebar } = useSidebar()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  const navigationShortcuts: readonly {
    readonly keys: HotkeySequence
    readonly to: string
    readonly name: string
  }[] = [
    { keys: ["G", "I"], to: "/issues", name: t("shortcuts.actions.goIssues") },
    { keys: ["G", "E"], to: "/events", name: t("shortcuts.actions.goEvents") },
    { keys: ["G", "P"], to: "/performance", name: t("shortcuts.actions.goPerformance") },
    { keys: ["G", "D"], to: "/dashboards", name: t("shortcuts.actions.goDashboards") },
    { keys: ["G", "M"], to: "/monitors", name: t("shortcuts.actions.goMonitors") },
    {
      keys: ["G", "S"],
      to: "/settings/organization/projects",
      name: t("shortcuts.actions.goSettings"),
    },
  ]

  useHotkeys([
    {
      hotkey: "/",
      callback: focusSearchInput,
      options: {
        meta: { name: t("shortcuts.actions.focusSearch"), group: t("shortcuts.groups.general") },
      },
    },
    {
      hotkey: "Mod+B",
      callback: toggleSidebar,
      options: {
        meta: {
          name: t("shortcuts.actions.toggleSidebar"),
          group: t("shortcuts.groups.general"),
        },
      },
    },
    {
      hotkey: "?",
      callback: () => {
        setShortcutsOpen((open) => !open)
      },
      options: {
        meta: {
          name: t("shortcuts.actions.showShortcuts"),
          group: t("shortcuts.groups.general"),
        },
      },
    },
    ...navigationShortcuts.map(({ keys, to, name }) => ({
      hotkey: keys,
      callback: () => {
        void navigate({ to })
      },
      options: { meta: { name, group: t("shortcuts.groups.navigation") } },
    })),
  ])

  return <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
}
