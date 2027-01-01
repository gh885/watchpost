import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { IconProject } from "@sentry/icons/project"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams, useRouterState } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/auth/organization.ts"
import { issueQueries } from "#/domains/issues/queries.ts"
import {
  parseIssuesSearch,
  savedViewSearch,
  type IssueFeedView,
  type IssuesSearch,
} from "#/domains/issues/search/params.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseProjectId } from "#/shared/api/ids.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"
import { Separator } from "@/components/ui/separator.tsx"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet.tsx"
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar.tsx"

import { issueViewLabel, sectionLabel, useActiveSettingsScope, type SectionId } from "./nav.ts"
import { NavRail } from "./NavRail.tsx"
import { settingsGroups, settingsScopeLabel } from "./settings-nav.ts"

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
          <SettingsHeader />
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
        {section === "issues" && <IssueNavigation />}
        {section === "events" && (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink to="/events" isActive={pathname === "/events" || pathname === "/events/"}>
              <span>{t("explore.errors")}</span>
            </NavMenuLink>
            <NavMenuLink to="/events/releases" isActive={pathname.startsWith("/events/releases")}>
              <span>{t("explore.releases")}</span>
            </NavMenuLink>
          </SidebarMenu>
        )}
        {section === "settings" && <SettingsNavigation />}
        {section === "performance" && (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink
              to="/performance"
              isActive={pathname === "/performance" || pathname.startsWith("/performance/")}
            >
              <span>{t("performance.overview")}</span>
            </NavMenuLink>
            <NavMenuLink
              to="/traces"
              isActive={pathname === "/traces" || pathname.startsWith("/traces/")}
            >
              <span>{t("performance.traces")}</span>
            </NavMenuLink>
          </SidebarMenu>
        )}
        {section === "monitors" && (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink
              to="/monitors"
              isActive={
                pathname === "/monitors" ||
                (pathname.startsWith("/monitors/") && !pathname.startsWith("/monitors/uptime"))
              }
            >
              <span>{t("monitors.crons")}</span>
            </NavMenuLink>
            <NavMenuLink
              to="/monitors/uptime"
              isActive={pathname === "/monitors/uptime" || pathname.startsWith("/monitors/uptime/")}
            >
              <span>{t("monitors.uptime")}</span>
            </NavMenuLink>
          </SidebarMenu>
        )}
        {section === "dashboards" && (
          <SidebarMenu className="console-section-menu">
            <NavMenuLink to="/dashboards" isActive>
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
          document.querySelector<HTMLButtonElement>('[data-slot="mobile-header"] > button')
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
  readonly to:
    | "/issues"
    | "/events"
    | "/events/releases"
    | "/performance"
    | "/traces"
    | "/dashboards"
    | "/monitors"
    | "/monitors/uptime"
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

function SettingsHeader() {
  const { t } = useTranslation("nav")
  const scope = useActiveSettingsScope()
  const projectId = useParams({ strict: false, select: (params) => params.projectId })
  const { organizationId, organizations } = useActiveOrganization()
  const projects = useProjects(projectId)
  let name: string
  if (scope === "project") {
    name =
      projects.projects.find((project) => project.projectId === projectId)?.slug ?? projectId ?? ""
  } else if (scope === "account") {
    name = settingsScopeLabel(t, "account")
  } else {
    name =
      organizations.find((organization) => organization.id === organizationId)?.name ??
      t("organization")
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
      {scope !== "account" && (
        <span
          className="flex size-5 flex-none items-center justify-center overflow-hidden rounded-2xs bg-surface-raised text-micro font-semibold uppercase"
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
  const scope = useActiveSettingsScope()
  const rawProjectId = useParams({ strict: false, select: (params) => params.projectId })
  const parsedProjectId = rawProjectId === undefined ? undefined : parseProjectId(rawProjectId)
  const projectId = parsedProjectId === false ? undefined : parsedProjectId
  const groups = settingsGroups(t, scope, projectId)
  const close = () => {
    setOpenMobile(false)
  }
  const renderItems = (items: (typeof groups)[number]["items"]) => (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            {...item.link}
            activeProps={{ "aria-current": "page" }}
            className="console-settings-item relative flex h-8 items-center rounded-md pr-2 pl-9 text-sm text-muted-foreground hover:bg-hover hover:text-foreground active:bg-active active:text-foreground"
            onClick={close}
          >
            <span className="truncate">{item.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  )

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-1 py-2">
        {groups.map((group, index) => (
          <div key={group.id} className="console-settings-group">
            {index === 0 ? (
              renderItems(group.items)
            ) : (
              <>
                <div className="my-2 mr-2 ml-9">
                  <Separator />
                </div>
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
    </ScrollArea>
  )
}

function IssueNavigation() {
  const { t } = useTranslation("nav")
  const search = useRouterState({ select: (s) => parseIssuesSearch(s.location.search) })
  const activeView = search.view ?? "feed"
  const saved = useQuery(issueQueries.views(search.projectId))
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
          <span>{issueViewLabel(t, view)}</span>
        </NavMenuLink>
      ))}
    </SidebarMenu>
  )

  return (
    <div className="px-1 py-2">
      {menu(["feed"])}
      <div className="m-2">
        <Separator />
      </div>
      {menu(["errors", "metrics", "warnings", "feedback"])}
      <div className="m-2">
        <Separator />
      </div>
      <Collapsible defaultOpen>
        <CollapsibleTrigger className="console-navigation-group">
          <IconChevron aria-hidden="true" direction="down" />
          <span>{t("issues.autofix")}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>{menu(["autofix", "recent"])}</CollapsibleContent>
      </Collapsible>
      <div className="m-2">
        <Separator />
      </div>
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
