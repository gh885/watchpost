import { IconPanel } from "@sentry/icons/panel"
import { HotkeysProvider } from "@tanstack/react-hotkeys"
import { useRouterState } from "@tanstack/react-router"
import type { CSSProperties, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button.tsx"
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar.tsx"

import { ConsoleHotkeys } from "./ConsoleHotkeys.tsx"
import { useActiveSection } from "./nav.ts"
import { NavRail } from "./NavRail.tsx"
import { SectionNav } from "./SectionNav.tsx"

const SIDEBAR_STYLE: CSSProperties = { "--sidebar-width": "201px" }

export function ConsoleLayout({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("nav")
  const section = useActiveSection()

  return (
    <HotkeysProvider>
      <SidebarProvider mobileBreakpoint={992} className="console-shell" style={SIDEBAR_STYLE}>
        <a
          className="console-skip-link fixed top-2 left-2 rounded-md border bg-background px-4 py-2 text-foreground"
          href="#main"
        >
          {t("aria.skipToContent")}
        </a>
        <NavRail />
        <SectionNav section={section} />
        <ConsoleHotkeys />
        <main
          id="main"
          tabIndex={-1}
          className="console-main relative flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <RouteProgressBar />
          <ExpandNavigation />
          {children}
        </main>
      </SidebarProvider>
    </HotkeysProvider>
  )
}

function RouteProgressBar() {
  const isLoading = useRouterState({ select: (state) => state.isLoading })
  if (!isLoading) return null
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 animate-pulse bg-primary"
    />
  )
}

function ExpandNavigation() {
  const { t } = useTranslation("nav")
  const { open, isMobile, toggleSidebar } = useSidebar()
  if (open || isMobile) return null
  return (
    <div className="console-expand-navigation absolute top-0 left-0 z-20 flex h-header w-10 items-center justify-center">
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
