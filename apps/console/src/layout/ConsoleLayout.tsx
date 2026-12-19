import { IconPanel } from "@sentry/icons/panel"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { useOrganizations } from "#/domains/organizations/queries.ts"
import { Button, SidebarProvider, Spinner, useSidebar } from "@/index.ts"

import { resolveSection } from "./nav.ts"
import { NavRail } from "./NavRail.tsx"
import { SectionNav } from "./SectionNav.tsx"

const SIDEBAR_STYLE: CSSProperties = { "--sidebar-width": "201px" }

export function ConsoleLayout({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session, isPending } = authClient.useSession()
  const userId = session?.user.id
  const previousUserId = useRef<string | undefined>(undefined)
  const organizations = useOrganizations()

  useEffect(() => {
    if (previousUserId.current !== undefined && previousUserId.current !== userId) {
      void queryClient.cancelQueries()
      queryClient.clear()
    }
    previousUserId.current = userId
  }, [userId, queryClient])

  useEffect(() => {
    if (!isPending && session === null) void navigate({ to: "/login", replace: true })
  }, [isPending, session, navigate])

  useEffect(() => {
    const first = organizations.data?.[0]
    if (
      session === null ||
      first === undefined ||
      organizations.data?.some(
        (organization) => organization.id === session.session.activeOrganizationId,
      ) === true
    ) {
      return
    }
    void authClient.organization.setActive({ organizationId: first.id })
  }, [session, organizations.data])

  if (isPending || session === null) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Spinner aria-label={t("common:query.loading")} />
      </div>
    )
  }

  return (
    <SidebarProvider mobileBreakpoint={992} className="console-shell" style={SIDEBAR_STYLE}>
      <a
        className="console-skip-link fixed top-2 left-2 rounded-md border bg-background px-4 py-2 text-foreground"
        href="#main"
      >
        {t("aria.skipToContent")}
      </a>
      <NavRail />
      <SectionNav section={resolveSection(pathname)} />
      <main
        id="main"
        tabIndex={-1}
        className="console-main relative flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <ExpandNavigation />
        {children}
      </main>
    </SidebarProvider>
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
