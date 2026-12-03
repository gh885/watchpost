import { Link, useRouterState } from "@tanstack/react-router"
import { PanelLeftCloseIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@watchpost/ui"
import { cn } from "cn"

import type { IssuesSearch } from "#/domains/issues/model.ts"

import { ISSUE_VIEWS, sectionLabel, type SectionId, viewLabel } from "./nav.ts"

export function SectionNav({
  section,
  onCollapse,
}: {
  readonly section: SectionId
  readonly onCollapse: () => void
}) {
  const { t } = useTranslation("nav")

  return (
    <nav
      aria-label={t("aria.secondary")}
      className="hidden w-56 shrink-0 flex-col gap-1 border-r border-border bg-sidebar md:flex"
    >
      <div className="flex h-12 items-center justify-between px-3">
        <span className="text-sm font-medium">{sectionLabel(t, section)}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("actions.collapse")}
          onClick={onCollapse}
        >
          <PanelLeftCloseIcon />
        </Button>
      </div>

      <div className="flex flex-col gap-0.5 px-2 pb-3">
        {section === "issues" && <IssueViews />}
        {section === "events" && <NavItem to="/events" label={t("sections.events")} active />}
        {section === "settings" && (
          <NavItem to="/settings" label={t("settings.credentials")} active />
        )}
      </div>
    </nav>
  )
}

function IssueViews() {
  const { t } = useTranslation("nav")
  const status = useRouterState({
    select: (state) => (state.location.search as IssuesSearch).status,
  })

  return ISSUE_VIEWS.map((view) => (
    <Link
      key={view ?? "all"}
      to="/issues"
      search={view === undefined ? {} : { status: view }}
      className={cn(
        "flex h-8 items-center rounded-md px-2 text-sm transition-colors",
        status === view
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-hover hover:text-foreground",
      )}
    >
      {viewLabel(t, view)}
    </Link>
  ))
}

function NavItem({
  to,
  label,
  active = false,
}: {
  readonly to: "/issues" | "/events" | "/settings"
  readonly label: string
  readonly active?: boolean
}) {
  return (
    <Link
      to={to}
      className={cn(
        "flex h-8 items-center rounded-md px-2 text-sm transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-hover hover:text-foreground",
      )}
    >
      {label}
    </Link>
  )
}
