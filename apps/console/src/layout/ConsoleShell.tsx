import { useRouterState } from "@tanstack/react-router"
import { PanelLeftOpenIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@watchpost/ui"

import { NavRail } from "./NavRail.tsx"
import { resolveSection } from "./nav.ts"
import { SectionNav } from "./SectionNav.tsx"

export function ConsoleShell({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [navOpen, setNavOpen] = useState(true)
  const section = resolveSection(pathname)

  return (
    <div className="flex min-h-svh bg-surface">
      <NavRail />
      {navOpen ? (
        <SectionNav section={section} onCollapse={() => setNavOpen(false)} />
      ) : (
        <div className="hidden w-10 shrink-0 border-r border-border bg-sidebar pt-3 md:block">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("actions.expand")}
            onClick={() => setNavOpen(true)}
          >
            <PanelLeftOpenIcon />
          </Button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}
