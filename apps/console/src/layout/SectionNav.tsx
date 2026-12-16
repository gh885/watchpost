import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { IconProject } from "@sentry/icons/project"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { Option } from "effect"
import type { MouseEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { useSavedIssueViews } from "#/domains/issues/queries.ts"
import { savedViewSearch } from "#/domains/issues/SavedIssueViews.tsx"
import type { IssueFeedView, IssuesSearch } from "#/domains/issues/search.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/index.ts"

import {
  issueViewLabels,
  sectionLabel,
  settingsGroups,
  settingsProjectIdOf,
  settingsScopeLabel,
  settingsScopeOf,
  type SectionId,
} from "./nav.ts"
import { NavRail } from "./NavRail.tsx"

const DIVIDER = "h-px box-content border-b border-border-secondary"

export function SectionNav({ section }: { readonly section: SectionId }) {
  const { t } = useTranslation("nav")
  const { isMobile, openMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const nav = (
    <nav
      id="section-navigation"
      aria-label={t("aria.secondary")}
      className="flex min-h-0 flex-1 flex-col"
    >
      <SidebarHeader className="console-secondary-header">
        {section === "settings" ? (
          <SettingsHeader pathname={pathname} />
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium">
            {sectionLabel(t, section)}
          </h2>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("actions.collapse")}
          aria-controls="section-navigation"
          aria-expanded
          onClick={toggleSidebar}
        >
          {isMobile ? (
            <IconClose aria-hidden="true" />
          ) : (
            <IconChevron aria-hidden="true" direction="left" isDouble />
          )}
        </Button>
      </SidebarHeader>
      <SidebarContent>
        {section === "issues" ? (
          <IssueNavigation />
        ) : section === "events" ? (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink to="/events" isActive={pathname === "/events" || pathname === "/events/"}>
              <span>{t("explore.errors")}</span>
            </NavMenuLink>
            <NavMenuLink to="/events/releases" isActive={pathname.startsWith("/events/releases")}>
              <span>{t("explore.releases")}</span>
            </NavMenuLink>
          </SidebarMenu>
        ) : section === "settings" ? (
          <SettingsNavigation />
        ) : (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink to={section === "dashboards" ? "/dashboards" : "/monitors"} isActive>
              <span>{sectionLabel(t, section)}</span>
            </NavMenuLink>
          </SidebarMenu>
        )}
      </SidebarContent>
    </nav>
  )

  return isMobile ? (
    <Sheet open={openMobile} onOpenChange={setOpenMobile}>
      <SheetContent
        side="left"
        data-presentation="navigation"
        showCloseButton={false}
        finalFocus={() =>
          document.querySelector<HTMLButtonElement>(".console-mobile-header > button")
        }
      >
        <SheetTitle className="sr-only">{sectionLabel(t, section)}</SheetTitle>
        <SheetDescription className="sr-only">{t("aria.secondary")}</SheetDescription>
        <NavRail inDrawer />
        {nav}
      </SheetContent>
    </Sheet>
  ) : (
    <Sidebar className="console-secondary" data-settings={section === "settings"}>
      {nav}
    </Sidebar>
  )
}

function NavMenuLink({
  to,
  search,
  isActive,
  children,
}: {
  readonly to: "/issues" | "/events" | "/events/releases" | "/dashboards" | "/monitors"
  readonly search?: IssuesSearch
  readonly isActive?: boolean
  readonly children: ReactNode
}) {
  const { setOpenMobile } = useSidebar()
  const close = () => {
    setOpenMobile(false)
  }
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive ?? false}
        render={
          to === "/issues" ? (
            <Link to="/issues" search={search ?? {}} onClick={close} />
          ) : (
            <Link to={to} onClick={close} />
          )
        }
      >
        {children}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function SettingsHeader({ pathname }: { readonly pathname: string }) {
  const { t } = useTranslation("nav")
  const scope = settingsScopeOf(pathname)
  const projectId = settingsProjectIdOf(pathname)
  const { organizationId, organizations } = useActiveOrganization()
  const projects = useProjects(projectId, { autoSelect: false })
  const name =
    scope === "project"
      ? (projects.projects.find((project) => project.projectId === projectId)?.slug ??
        projectId ??
        "")
      : scope === "account"
        ? settingsScopeLabel(t, "account")
        : (organizations.find((organization) => organization.id === organizationId)?.name ??
          t("organization"))

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
      {scope !== "account" && (
        <span
          className="console-settings-header-avatar flex size-5 flex-none items-center justify-center overflow-hidden rounded-2xs bg-surface-raised font-semibold uppercase"
          aria-hidden="true"
        >
          {scope === "project" ? <IconProject className="size-5" /> : name.slice(0, 1)}
        </span>
      )}
      <span className="truncate">{name}</span>
    </div>
  )
}

function SettingsNavigation() {
  const { t } = useTranslation("nav")
  const { setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const groups = settingsGroups(t, settingsScopeOf(pathname), settingsProjectIdOf(pathname) ?? "")
  const go = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    setOpenMobile(false)
    void navigate({ href })
  }
  const renderItems = (items: (typeof groups)[number]["items"]) => (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={item.href}
            aria-current={
              pathname === item.href ||
              (item.match === "prefix" && pathname.startsWith(`${item.href}/`))
                ? "page"
                : undefined
            }
            className="console-settings-item relative flex h-8 items-center rounded-md pr-2 pl-9 text-sm text-muted-foreground hover:bg-hover hover:text-foreground active:bg-active active:text-foreground"
            onClick={go(item.href)}
          >
            <span className="truncate">{item.label}</span>
          </a>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-2">
      {groups.map((group, index) => (
        <div key={group.id} className="console-settings-group">
          {index === 0 ? (
            renderItems(group.items)
          ) : (
            <>
              <div className={`${DIVIDER} my-2 mr-2 ml-9`} />
              <Collapsible defaultOpen>
                <CollapsibleTrigger className="console-navigation-group">
                  <IconChevron aria-hidden="true" direction="down" />
                  <span>{group.title}</span>
                </CollapsibleTrigger>
                <CollapsibleContent>{renderItems(group.items)}</CollapsibleContent>
              </Collapsible>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

function IssueNavigation() {
  const { t } = useTranslation("nav")
  const search = useRouterState({ select: (s) => s.location.search as IssuesSearch })
  const activeView = search.view ?? "feed"
  const saved = useSavedIssueViews(
    Option.fromUndefinedOr(authClient.useSession().data?.user.id),
    search.projectId ?? "",
  )
  const labels = issueViewLabels(t)
  const menu = (views: readonly IssueFeedView[]) => (
    <SidebarMenu>
      {views.map((view) => (
        <NavMenuLink
          key={view}
          to="/issues"
          search={view === "feed" ? {} : { view }}
          isActive={activeView === view}
        >
          <span className="flex w-5.5 flex-none items-center justify-center" aria-hidden="true">
            {view === "autofix" && (
              <IconBroadcast
                aria-hidden="true"
                className="rounded-xs bg-success-muted p-0.75 text-success"
              />
            )}
          </span>
          <span>{labels[view]}</span>
        </NavMenuLink>
      ))}
    </SidebarMenu>
  )

  return (
    <div className="px-1 py-2">
      {menu(["feed"])}
      <div className={`${DIVIDER} m-2`} />
      {menu(["errors", "metrics", "warnings", "feedback"])}
      <div className={`${DIVIDER} m-2`} />
      <Collapsible defaultOpen>
        <CollapsibleTrigger className="console-navigation-group">
          <IconChevron aria-hidden="true" direction="down" />
          <span>{t("issues.autofix")}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>{menu(["autofix", "recent"])}</CollapsibleContent>
      </Collapsible>
      <div className={`${DIVIDER} m-2`} />
      {menu(["views"])}
      <SidebarMenu>
        {saved.data?.views.map((view) => (
          <NavMenuLink key={view.id} to="/issues" search={savedViewSearch(view)}>
            <span className="truncate">{view.name}</span>
          </NavMenuLink>
        ))}
      </SidebarMenu>
    </div>
  )
}
