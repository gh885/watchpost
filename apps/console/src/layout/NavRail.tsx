import { Link, useRouterState } from "@tanstack/react-router"
import { CircleHelpIcon, MoonIcon, SunIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button, useTheme } from "@watchpost/ui"
import { cn } from "cn"

import { LocaleSwitcher } from "./LocaleSwitcher.tsx"
import { resolveSection, sectionLabel, SECTIONS } from "./nav.ts"

const BRAND_MARK = "W"

export function NavRail() {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const section = resolveSection(pathname)
  const { theme, setTheme } = useTheme()

  return (
    <nav
      aria-label={t("aria.main")}
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-background py-2"
    >
      <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground">
        {BRAND_MARK}
      </div>

      {SECTIONS.map((item) => {
        const active = item.id === section

        return (
          <Link
            key={item.id}
            to={item.to}
            className={cn(
              "flex w-12 flex-col items-center gap-1 rounded-md py-1.5 text-xs transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-hover hover:text-foreground",
            )}
          >
            <item.icon className="size-5" />
            <span className="truncate">{sectionLabel(t, item.id)}</span>
          </Link>
        )
      })}

      <div className="mt-auto flex flex-col items-center gap-1">
        <LocaleSwitcher />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("actions.help")}>
          <CircleHelpIcon />
        </Button>
        <div className="mt-1 flex size-7 items-center justify-center rounded-full bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">
          {BRAND_MARK}
        </div>
      </div>
    </nav>
  )
}
