import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { IconProject } from "@sentry/icons/project"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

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

import type { IssueFeedView, IssuesSearch } from "#/domains/issues/search.ts"
import { authClient } from "#/auth/client.ts"
import { useSavedIssueViews } from "#/domains/issues/queries.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { savedViewSearch } from "#/domains/issues/SavedIssueViews.tsx"

import { NavRail } from "./NavRail.tsx"

import {
  EXPLORE_SECTIONS,
  issueViewLabels,
  sectionLabel,
  settingsGroups,
  settingsProjectIdOf,
  settingsScopeLabel,
  settingsScopeOf,
  type SettingsNavGroup,
  type SettingsNavItem,
  type SectionId,
} from "./nav.ts"

export function SectionNav({ section }: { readonly section: SectionId }) {
  const { t } = useTranslation("nav")
  const { isMobile, openMobile, setOpenMobile } = useSidebar()

  if (isMobile) {
    return (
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
          <SectionNavigationContent section={section} />
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Sidebar className="console-secondary" data-settings={section === "settings"}>
      <SectionNavigationContent section={section} />
    </Sidebar>
  )
}

function SectionNavigationContent({ section }: { readonly section: SectionId }) {
  const { t } = useTranslation("nav")
  const { isMobile, toggleSidebar, setOpenMobile } = useSidebar()
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  return (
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
          <ExploreNavigation />
        ) : section === "settings" ? (
          <SettingsNavigation />
        ) : (
          <SidebarMenu className="console-section-menu">
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive
                render={
                  <Link
                    to={section === "dashboards" ? "/dashboards" : "/monitors"}
                    onClick={() => {
                      setOpenMobile(false)
                    }}
                  />
                }
              >
                <span>{sectionLabel(t, section)}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarContent>
    </nav>
  )
}

function ExploreNavigation() {
  const { t } = useTranslation("nav")
  const { setOpenMobile } = useSidebar()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  return (
    <SidebarMenu className="console-section-menu">
      {EXPLORE_SECTIONS.map((entry) => (
        <SidebarMenuItem key={entry.id}>
          <SidebarMenuButton
            isActive={
              entry.id === "releases"
                ? pathname.startsWith(entry.to)
                : pathname === entry.to || pathname === `${entry.to}/`
            }
            render={
              <Link
                to={entry.to}
                onClick={() => {
                  setOpenMobile(false)
                }}
              />
            }
          >
            <span>{entry.label(t)}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  )
}

function SettingsHeader({ pathname }: { readonly pathname: string }) {
  const { t } = useTranslation("nav")
  const scope = settingsScopeOf(pathname)
  const projectId = settingsProjectIdOf(pathname)
  const organization = useActiveOrganization()
  const projects = useProjects(projectId, { autoSelect: false })
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)
  const active = organization.organizations.find(
    (candidate) => candidate.id === organization.organizationId,
  )
  const name =
    scope === "project"
      ? (project?.slug ?? projectId ?? "")
      : scope === "account"
        ? settingsScopeLabel(t, "account")
        : (active?.name ?? t("organization"))

  return (
    <div className="console-settings-header">
      {scope === "organization" ? (
        <span className="console-settings-header-avatar" aria-hidden="true">
          {name.slice(0, 1)}
        </span>
      ) : null}
      {scope === "project" ? (
        <span className="console-settings-header-avatar" aria-hidden="true">
          <IconProject />
        </span>
      ) : null}
      <span className="truncate">{name}</span>
    </div>
  )
}

function SettingsNavigation() {
  const { t } = useTranslation("nav")
  const { setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const scope = settingsScopeOf(pathname)
  const projectId = settingsProjectIdOf(pathname) ?? ""
  const groups = settingsGroups(scope, projectId)

  const go = (href: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    setOpenMobile(false)
    void navigate({ href })
  }

  const isActive = (item: SettingsNavItem) =>
    pathname === item.href || (item.match === "prefix" && pathname.startsWith(`${item.href}/`))

  return (
    <div className="console-settings-sections">
      {groups.map((group, index) => (
        <div key={group.id} className="console-settings-group">
          {index === 0 ? null : (
            <div className="console-navigation-divider console-settings-divider" />
          )}
          {index === 0 ? (
            <SettingsItems group={group} isActive={isActive} go={go} />
          ) : (
            <Collapsible defaultOpen>
              <CollapsibleTrigger className="console-navigation-group">
                <IconChevron aria-hidden="true" direction="down" />
                <span>{group.title(t)}</span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SettingsItems group={group} isActive={isActive} go={go} />
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      ))}
    </div>
  )
}

function SettingsItems({
  group,
  isActive,
  go,
}: {
  readonly group: SettingsNavGroup
  readonly isActive: (item: SettingsNavItem) => boolean
  readonly go: (href: string) => (event: React.MouseEvent<HTMLAnchorElement>) => void
}) {
  const { t } = useTranslation("nav")
  return (
    <ul className="console-settings-items">
      {group.items.map((item) => (
        <li key={item.id}>
          <a
            href={item.href}
            aria-current={isActive(item) ? "page" : undefined}
            className="console-settings-item"
            onClick={go(item.href)}
          >
            <span className="truncate">{item.label(t)}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

function IssueNavigation() {
  const { t } = useTranslation("nav")
  const { setOpenMobile } = useSidebar()
  const search = useRouterState({ select: (state) => state.location.search as IssuesSearch })
  const activeView = search.view ?? "feed"
  const { data: session } = authClient.useSession()
  const saved = useSavedIssueViews(Option.fromUndefinedOr(session?.user.id), search.projectId ?? "")
  const labels = issueViewLabels(t)
  const menu = (views: readonly IssueFeedView[]) => (
    <SidebarMenu>
      {views.map((view) => (
        <SidebarMenuItem key={view}>
          <SidebarMenuButton
            isActive={activeView === view}
            render={
              <Link
                to="/issues"
                search={view === "feed" ? {} : { view }}
                onClick={() => {
                  setOpenMobile(false)
                }}
              />
            }
          >
            <span
              className="console-secondary-leading flex w-5.5 flex-none items-center justify-center"
              aria-hidden="true"
            >
              {view === "autofix" && <IconBroadcast aria-hidden="true" />}
            </span>
            <span>{labels[view]}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  )

  return (
    <div className="console-issue-navigation">
      {menu(["feed"])}
      <div className="console-navigation-divider m-2" />
      {menu(["errors", "metrics", "warnings", "feedback"])}
      <div className="console-navigation-divider m-2" />
      <Collapsible defaultOpen>
        <CollapsibleTrigger className="console-navigation-group">
          <IconChevron aria-hidden="true" direction="down" />
          <span>{t("issues.autofix")}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>{menu(["autofix", "recent"])}</CollapsibleContent>
      </Collapsible>
      <div className="console-navigation-divider m-2" />
      {menu(["views"])}
      <SidebarMenu>
        {saved.data?.views.map((view) => (
          <SidebarMenuItem key={view.id}>
            <SidebarMenuButton
              render={
                <Link
                  to="/issues"
                  search={savedViewSearch(view)}
                  onClick={() => {
                    setOpenMobile(false)
                  }}
                />
              }
            >
              <span className="truncate">{view.name}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </div>
  )
}
