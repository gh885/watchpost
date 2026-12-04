import { IconPanel } from "@sentry/icons/panel"
import { useRouterState } from "@tanstack/react-router"
import type { CSSProperties, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button, SidebarProvider, useSidebar } from "@watchpost/ui"

import { NavRail } from "./NavRail.tsx"
import { resolveSection } from "./nav.ts"
import { SectionNav } from "./SectionNav.tsx"

const SIDEBAR_STYLE = { "--sidebar-width": "201px" } as CSSProperties

export function ConsoleShell({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const section = resolveSection(pathname)

  return (
    <SidebarProvider
      mobileBreakpoint={992}
      className="console-shell flex min-h-0 h-dvh overflow-hidden bg-background"
      style={SIDEBAR_STYLE}
    >
      <a
        className="console-skip-link top-2 left-2 rounded-md fixed py-2 px-4 border bg-background text-foreground"
        href="#main"
      >
        {t("aria.skipToContent")}
      </a>
      <NavRail />
      <SectionNav section={section} />
      <main id="main" tabIndex={-1} className="console-main flex min-w-0 min-h-0 flex-1 flex-col">
        <ExpandNavigation />
        {children}
      </main>
    </SidebarProvider>
  )
}

function ExpandNavigation() {
  const { t } = useTranslation("nav")
  const { open, isMobile, toggleSidebar } = useSidebar()

  if (open || isMobile) {
    return null
  }

  return (
    <div className="console-expand-navigation flex w-10 items-center justify-center">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("actions.expand")}
        aria-expanded={false}
        aria-controls="section-navigation"
        onClick={toggleSidebar}
      >
        <IconPanel aria-hidden="true" direction="left" />
      </Button>
    </div>
  )
}
