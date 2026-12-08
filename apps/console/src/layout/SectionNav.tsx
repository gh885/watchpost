import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { Link, useRouterState } from "@tanstack/react-router"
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
} from "@watchpost/ui"

import type { IssueFeedView, IssuesSearch } from "#/domains/issues/search.ts"
import { authClient } from "#/auth/client.ts"
import { useSavedIssueViews } from "#/domains/issues/queries.ts"
import { savedViewSearch } from "#/domains/issues/SavedIssueViews.tsx"

import { NavRail } from "./NavRail.tsx"

import { issueViewLabels, sectionLabel, type SectionId } from "./nav.ts"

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
    <Sidebar className="console-secondary">
      <SectionNavigationContent section={section} />
    </Sidebar>
  )
}

function SectionNavigationContent({ section }: { readonly section: SectionId }) {
  const { t } = useTranslation("nav")
  const { isMobile, toggleSidebar, setOpenMobile } = useSidebar()

  return (
    <nav
      id="section-navigation"
      aria-label={t("aria.secondary")}
      className="flex min-h-0 flex-1 flex-col"
    >
      <SidebarHeader className="console-secondary-header">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{sectionLabel(t, section)}</h2>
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
        ) : (
          <SidebarMenu className="console-section-menu">
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive
                render={
                  <Link
                    to={
                      section === "settings"
                        ? "/settings"
                        : section === "events"
                          ? "/events"
                          : section === "dashboards"
                            ? "/dashboards"
                            : "/monitors"
                    }
                    onClick={() => {
                      setOpenMobile(false)
                    }}
                  />
                }
              >
                <span>
                  {section === "settings" ? t("settings.credentials") : sectionLabel(t, section)}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarContent>
    </nav>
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
        <CollapsibleTrigger className="console-navigation-group flex w-full h-8 items-center gap-2.5 rounded-md py-0 px-3 text-foreground font-medium text-left cursor-pointer">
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
