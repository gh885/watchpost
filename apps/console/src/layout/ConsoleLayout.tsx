import { IconPanel } from "@sentry/icons/panel"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { type CSSProperties, type ReactNode, useEffect } from "react"
import { useTranslation } from "react-i18next"

import { Button, SidebarProvider, Spinner, useSidebar } from "@watchpost/ui"

import { authClient } from "#/auth/client.ts"
import { useOrganizations } from "#/domains/organizations/queries.ts"

import { NavRail } from "./NavRail.tsx"
import { resolveSection } from "./nav.ts"
import { SectionNav } from "./SectionNav.tsx"

const SIDEBAR_STYLE: CSSProperties = { "--sidebar-width": "201px" }

export function ConsoleLayout({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const section = resolveSection(pathname)
  const navigate = useNavigate()
  const { data: session, isPending } = authClient.useSession()
  const organizations = useOrganizations()

  useEffect(() => {
    if (!isPending && session === null) void navigate({ to: "/login", replace: true })
  }, [isPending, session, navigate])

  useEffect(() => {
    const organization = organizations.data?.[0]
    if (session === null || organization === undefined) return
    if (
      organizations.data?.some((item) => item.id === session.session.activeOrganizationId) === true
    )
      return
    void authClient.organization.setActive({ organizationId: organization.id })
  }, [session, organizations.data])

  if (isPending || session === null) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Spinner />
      </div>
    )
  }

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
