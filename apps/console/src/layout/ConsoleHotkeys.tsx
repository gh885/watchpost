import { useHotkeys } from "@tanstack/react-hotkeys"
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
    {
      hotkey: ["G", "I"],
      callback: () => {
        void navigate({ to: "/issues" })
      },
      options: {
        meta: { name: t("shortcuts.actions.goIssues"), group: t("shortcuts.groups.navigation") },
      },
    },
    {
      hotkey: ["G", "E"],
      callback: () => {
        void navigate({ to: "/events" })
      },
      options: {
        meta: { name: t("shortcuts.actions.goEvents"), group: t("shortcuts.groups.navigation") },
      },
    },
    {
      hotkey: ["G", "P"],
      callback: () => {
        void navigate({ to: "/performance" })
      },
      options: {
        meta: {
          name: t("shortcuts.actions.goPerformance"),
          group: t("shortcuts.groups.navigation"),
        },
      },
    },
    {
      hotkey: ["G", "D"],
      callback: () => {
        void navigate({ to: "/dashboards" })
      },
      options: {
        meta: {
          name: t("shortcuts.actions.goDashboards"),
          group: t("shortcuts.groups.navigation"),
        },
      },
    },
    {
      hotkey: ["G", "M"],
      callback: () => {
        void navigate({ to: "/monitors" })
      },
      options: {
        meta: { name: t("shortcuts.actions.goMonitors"), group: t("shortcuts.groups.navigation") },
      },
    },
    {
      hotkey: ["G", "S"],
      callback: () => {
        void navigate({ to: "/settings/organization/projects" })
      },
      options: {
        meta: { name: t("shortcuts.actions.goSettings"), group: t("shortcuts.groups.navigation") },
      },
    },
  ])

  return <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
}
