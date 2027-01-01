import { IconArrow } from "@sentry/icons/arrow"
import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconCircleDashed } from "@sentry/icons/circleDashed"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconLightning } from "@sentry/icons/lightning"
import { IconMenu } from "@sentry/icons/menu"
import { IconSearch } from "@sentry/icons/search"
import { IconSettings } from "@sentry/icons/settings"
import { IconSupport } from "@sentry/icons/support"
import { Link, linkOptions, useParams } from "@tanstack/react-router"
import type { ComponentType } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/auth/organization.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { Avatar, AvatarFallback } from "@/components/ui/avatar.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"
import { useSidebar } from "@/components/ui/sidebar.tsx"
import { toast } from "@/components/ui/toast.tsx"

import { AccountMenu } from "./AccountMenu.tsx"
import { focusSearchInput } from "./focus-search.ts"
import { sectionLabel, SECTIONS, useActiveSection, useActiveSettingsScope } from "./nav.ts"
import { SETTINGS_SCOPES, settingsScopeLabel } from "./settings-nav.ts"

const RAIL_LINK =
  "console-rail-link flex h-15 min-w-0 flex-none flex-col items-center gap-1 rounded-2xs px-1 pt-1 pb-2 text-muted-foreground no-underline"

const railBody = (
  Icon: ComponentType<{ readonly "aria-hidden"?: "true"; readonly className?: string }>,
  label: string,
) => (
  <>
    <span className="console-rail-icon flex size-8 items-center justify-center rounded-md border border-transparent">
      <Icon aria-hidden="true" className="size-6" />
    </span>
    <span className="block max-w-full text-micro leading-4 font-medium tracking-tighter">
      {label}
    </span>
  </>
)

export function NavRail({ inDrawer = false }: { readonly inDrawer?: boolean }) {
  const { t } = useTranslation("nav")
  const routeProjectId = useParams({ strict: false, select: (params) => params.projectId })
  const section = useActiveSection()
  const activeScope = useActiveSettingsScope()
  const { isMobile, openMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const { organizationId, organizations } = useActiveOrganization()
  const projects = useProjects()

  if (isMobile && !inDrawer) {
    return (
      <header
        data-slot="mobile-header"
        className="flex h-header flex-none items-center justify-between border-b bg-surface px-3"
      >
        <Button
          size="icon"
          variant="outline"
          aria-label={openMobile ? t("actions.collapse") : t("actions.expand")}
          aria-controls="section-navigation"
          aria-expanded={openMobile}
          onClick={toggleSidebar}
        >
          <IconMenu aria-hidden="true" />
        </Button>
        <div className="flex items-center gap-2">
          <div className="flex h-8 items-center rounded-md border shadow-popup">
            <NavigationTools mobile />
          </div>
          <AccountMenu />
        </div>
      </header>
    )
  }

  const orgName = organizations.find((o) => o.id === organizationId)?.name ?? t("organization")
  const closeDrawer = () => {
    if (!inDrawer) setOpenMobile(false)
  }
  const projectId = routeProjectId ?? projects.projects[0]?.projectId
  const scopeLinks = {
    organization: linkOptions({ to: "/settings/organization/projects" }),
    account: linkOptions({ to: "/settings/account/api/auth-tokens" }),
    project:
      projectId === undefined
        ? linkOptions({ to: "/settings/organization/projects" })
        : linkOptions({ to: "/settings/projects/$projectId", params: { projectId } }),
  }

  return (
    <nav
      aria-label={t("aria.main")}
      className="z-20 flex h-full w-rail flex-none flex-col items-center border-r bg-card"
    >
      <div className="flex h-header w-full flex-none items-center justify-center border-b">
        {section === "settings" ? (
          <Link
            to="/issues"
            search={{}}
            aria-label={t("actions.backToApp")}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
            onClick={closeDrawer}
          >
            <IconArrow direction="left" aria-hidden="true" className="size-4" />
          </Link>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="cursor-pointer rounded-md shadow-popup focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label={t("actions.organization")}
                />
              }
            >
              <Avatar shape="square">
                <AvatarFallback variant="accent" className="text-base font-medium">
                  {orgName.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={isMobile ? "bottom" : "right"}
              align="start"
              className="min-w-50"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel>{orgName}</DropdownMenuLabel>
                <DropdownMenuItem render={<Link to="/settings/organization/projects" />}>
                  <IconSettings aria-hidden="true" />
                  {t("sections.settings")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <ScrollArea className="min-h-0 w-full flex-1">
        <div className="flex flex-col p-1">
          {section === "settings"
            ? SETTINGS_SCOPES.map(({ id, icon }) => {
                const label = settingsScopeLabel(t, id)
                const active = id === activeScope
                return (
                  <Link
                    key={id}
                    {...scopeLinks[id]}
                    aria-current={active ? "page" : undefined}
                    data-active={active}
                    className={RAIL_LINK}
                    onClick={closeDrawer}
                  >
                    {railBody(icon, label)}
                  </Link>
                )
              })
            : SECTIONS.map(({ id, to, icon }) => (
                <Link
                  key={id}
                  to={to}
                  aria-current={id === section ? "page" : undefined}
                  data-active={id === section}
                  className={RAIL_LINK}
                  onClick={closeDrawer}
                >
                  {railBody(icon, sectionLabel(t, id))}
                </Link>
              ))}
        </div>
      </ScrollArea>
      {!inDrawer && (
        <div className="flex flex-none flex-col items-center gap-2 py-2">
          <div className="console-rail-tools flex w-8 flex-col rounded-md border bg-card shadow-popup">
            <NavigationTools />
          </div>
          <AccountMenu />
        </div>
      )}
    </nav>
  )
}

function NavigationTools({ mobile = false }: { readonly mobile?: boolean }) {
  const { t } = useTranslation("nav")
  const { isMobile } = useSidebar()
  const unavailable = () => {
    toast.add({ title: t("preview.unavailable") })
  }
  const actions = {
    search: {
      name: "search",
      label: t("actions.search"),
      icon: IconSearch,
      onClick: focusSearchInput,
    },
    onboarding: {
      name: "onboarding",
      label: t("actions.onboarding"),
      icon: IconCircleDashed,
      onClick: unavailable,
    },
    upgrade: {
      name: "upgrade",
      label: t("actions.upgrade"),
      icon: IconLightning,
      onClick: unavailable,
    },
    whatsNew: {
      name: "whatsNew",
      label: t("actions.whatsNew"),
      icon: IconBroadcast,
      onClick: unavailable,
    },
  }
  const items = mobile
    ? [actions.onboarding, actions.upgrade, actions.search]
    : [actions.search, actions.onboarding, actions.upgrade, actions.whatsNew]
  const buttonClassName = mobile
    ? "flex size-7.5 cursor-pointer items-center justify-center border-r last-of-type:border-r-0"
    : "relative flex h-8 w-7.5 cursor-pointer items-center justify-center border-b text-foreground last:border-b-0"
  const iconClassName = mobile ? "size-3.5" : "size-4"
  const railMenuSide = isMobile ? "bottom" : "right"

  return (
    <>
      {items.map(({ name, label, icon: Icon, onClick }) => (
        <button
          key={name}
          type="button"
          className={buttonClassName}
          aria-label={label}
          onClick={onClick}
        >
          <Icon aria-hidden="true" className={iconClassName} />
          {!mobile && name === "onboarding" && (
            <span className="absolute text-micro text-accent-foreground">{5}</span>
          )}
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button type="button" className={buttonClassName} aria-label={t("actions.help")} />
          }
        >
          <IconEllipsis aria-hidden="true" className={iconClassName} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={mobile ? undefined : railMenuSide}
          align={mobile || !isMobile ? "end" : "center"}
          className={mobile ? undefined : "min-w-50"}
        >
          <DropdownMenuItem
            onClick={() => {
              toast.add({ title: t("preview.description") })
            }}
          >
            <IconSupport aria-hidden="true" />
            {t("actions.help")}
          </DropdownMenuItem>
          <DropdownMenuItem
            render={mobile ? undefined : <Link to="/settings/organization/projects" />}
            onClick={mobile ? unavailable : undefined}
          >
            {mobile ? <IconBroadcast aria-hidden="true" /> : <IconSettings aria-hidden="true" />}
            {mobile ? t("actions.whatsNew") : t("sections.settings")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
