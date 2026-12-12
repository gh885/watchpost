import { IconArrow } from "@sentry/icons/arrow"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconLightning } from "@sentry/icons/lightning"
import { IconSearch } from "@sentry/icons/search"
import { IconCircleDashed } from "@sentry/icons/circleDashed"
import { IconMenu } from "@sentry/icons/menu"
import { IconQuestion } from "@sentry/icons/question"
import { IconSettings } from "@sentry/icons/settings"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
  useSidebar,
  useTheme,
} from "@/index.ts"

import { authClient } from "#/auth/client.ts"
import { useOrganizations } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { LocaleSwitcher } from "./LocaleSwitcher.tsx"
import {
  resolveSection,
  sectionLabel,
  SECTIONS,
  SETTINGS_SCOPES,
  settingsProjectIdOf,
  settingsScopeLabel,
  settingsScopeOf,
  type SettingsScope,
} from "./nav.ts"

const FALLBACK_INITIAL = "W"

export function NavRail({ inDrawer = false }: { readonly inDrawer?: boolean }) {
  const { t } = useTranslation("nav")
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const section = resolveSection(pathname)
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const organizations = useOrganizations()
  const projects = useProjects(undefined, { autoSelect: false })
  const { data: session } = authClient.useSession()
  const activeOrganization = organizations.data?.find(
    (item) => item.id === session?.session.activeOrganizationId,
  )
  const organizationName = activeOrganization?.name ?? t("organization")

  if (isMobile && !inDrawer) return <MobileNavigationHeader />

  return (
    <nav
      aria-label={t("aria.main")}
      className="console-rail flex h-full flex-none flex-col items-center"
    >
      <div className="console-rail-header flex w-full flex-none items-center justify-center border-b">
        {section === "settings" ? (
          <a
            href="/issues"
            aria-label={t("actions.backToApp")}
            className="console-rail-back"
            onClick={(event) => {
              event.preventDefault()
              if (!inDrawer) setOpenMobile(false)
              void navigate({ href: "/issues" })
            }}
          >
            <IconArrow direction="left" aria-hidden="true" />
          </a>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="console-brand flex size-8 items-center justify-center overflow-hidden border rounded-md font-medium cursor-pointer"
                  aria-label={t("actions.organization")}
                />
              }
            >
              {organizationName.slice(0, 1).toUpperCase()}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={isMobile ? "bottom" : "right"}
              align="start"
              className="console-navigation-menu"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel>{organizationName}</DropdownMenuLabel>
                <DropdownMenuItem render={<Link to="/settings/organization/projects" />}>
                  <IconSettings aria-hidden="true" />
                  {t("sections.settings")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="flex w-full min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-1">
        {section === "settings"
          ? settingsRailEntries(pathname, projects.projects[0]?.projectId).map((entry) => (
              <a
                key={entry.id}
                href={entry.href}
                aria-label={settingsScopeLabel(t, entry.id)}
                aria-current={entry.id === settingsScopeOf(pathname) ? "page" : undefined}
                data-active={entry.id === settingsScopeOf(pathname)}
                className="console-rail-link flex min-w-0 flex-none flex-col items-center gap-1 text-muted-foreground no-underline"
                onClick={settingsRailClick(navigate, entry.href, inDrawer, setOpenMobile)}
              >
                <span className="console-rail-icon flex w-8 h-8 items-center justify-center rounded-md">
                  <entry.icon aria-hidden="true" />
                </span>
                <span className="console-rail-label max-w-full block font-medium leading-4">
                  {settingsScopeLabel(t, entry.id)}
                </span>
              </a>
            ))
          : SECTIONS.map((item) => (
              <Link
                key={item.id}
                to={item.to}
                aria-label={sectionLabel(t, item.id)}
                data-active={item.id === section}
                className="console-rail-link flex min-w-0 flex-none flex-col items-center gap-1 text-muted-foreground no-underline"
                onClick={() => {
                  if (!inDrawer) setOpenMobile(false)
                }}
              >
                <span className="console-rail-icon flex w-8 h-8 items-center justify-center rounded-md">
                  <item.icon aria-hidden="true" />
                </span>
                <span className="console-rail-label max-w-full block font-medium leading-4">
                  {sectionLabel(t, item.id)}
                </span>
              </Link>
            ))}
      </div>
      {!inDrawer && (
        <div className="flex flex-none flex-col items-center gap-2 py-2 px-0">
          <div className="console-rail-tools flex flex-col w-8 border rounded-md">
            <NavigationTools />
          </div>
          <AccountMenu />
        </div>
      )}
    </nav>
  )
}

function settingsRailEntries(
  pathname: string,
  fallbackProjectId?: string,
): readonly {
  readonly id: SettingsScope
  readonly icon: (typeof SETTINGS_SCOPES)[number]["icon"]
  readonly href: string
}[] {
  const projectId = settingsProjectIdOf(pathname) ?? fallbackProjectId
  return SETTINGS_SCOPES.map((scope) => ({
    id: scope.id,
    icon: scope.icon,
    href: settingsScopeHref(scope.id, projectId),
  }))
}

function settingsScopeHref(scope: SettingsScope, projectId: string | undefined): string {
  if (scope === "organization") return "/settings/organization/projects"
  if (scope === "account") return "/settings/account/api/auth-tokens"
  return projectId === undefined
    ? "/settings/organization/projects"
    : `/settings/projects/${projectId}`
}

function settingsRailClick(
  navigate: ReturnType<typeof useNavigate>,
  href: string,
  inDrawer: boolean,
  setOpenMobile: (open: boolean) => void,
) {
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    if (!inDrawer) setOpenMobile(false)
    void navigate({ href })
  }
}

function NavigationTools({ mobile = false }: { readonly mobile?: boolean }) {
  const { t } = useTranslation("nav")
  const { isMobile } = useSidebar()
  const unavailable = () => {
    toast.add({ title: t("preview.unavailable") })
  }
  const actions = {
    search: {
      label: t("actions.search"),
      icon: IconSearch,
      onClick: () => document.getElementById("issue-search")?.focus(),
    },
    onboarding: { label: t("actions.onboarding"), icon: IconCircleDashed, onClick: unavailable },
    upgrade: { label: t("actions.upgrade"), icon: IconLightning, onClick: unavailable },
    whatsNew: { label: t("actions.whatsNew"), icon: IconBroadcast, onClick: unavailable },
  }
  const order = mobile
    ? (["onboarding", "upgrade", "search"] as const)
    : (["search", "onboarding", "upgrade", "whatsNew"] as const)
  return (
    <>
      {order.map((name) => {
        const { label, icon: Icon, onClick } = actions[name]
        return (
          <button key={name} type="button" aria-label={label} onClick={onClick}>
            <Icon aria-hidden="true" />
            {!mobile && name === "onboarding" && (
              <span className="console-onboarding-count absolute text-accent-foreground">{5}</span>
            )}
          </button>
        )
      })}
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" aria-label={t("actions.help")} />}>
          <IconEllipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={mobile ? undefined : isMobile ? "bottom" : "right"}
          align={mobile || !isMobile ? "end" : "center"}
          className={mobile ? undefined : "console-navigation-menu"}
        >
          <DropdownMenuItem
            onClick={() => {
              toast.add({ title: t("preview.description") })
            }}
          >
            <IconQuestion aria-hidden="true" />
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

function AccountMenu() {
  const { t } = useTranslation("nav")
  const { theme, setTheme } = useTheme()
  const { isMobile } = useSidebar()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session } = authClient.useSession()
  const email = session?.user.email
  const initial = (email ?? FALLBACK_INITIAL).slice(0, 1).toUpperCase()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="console-user flex w-8 h-8 items-center justify-center overflow-hidden border rounded-md font-medium cursor-pointer"
            aria-label={t("actions.account")}
          />
        }
      >
        {initial}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? "bottom" : "right"}
        align={isMobile ? "center" : "end"}
        className="console-navigation-menu"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{email ?? t("actions.account")}</DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => {
              setTheme(theme === "dark" ? "light" : "dark")
            }}
          >
            {theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <LocaleSwitcher />
        <DropdownMenuItem render={<Link to="/settings/organization/projects" />}>
          <IconSettings aria-hidden="true" />
          {t("sections.settings")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            void (async () => {
              await authClient.signOut()
              await queryClient.cancelQueries()
              queryClient.clear()
              await navigate({ to: "/login", search: {} })
            })()
          }}
        >
          {t("actions.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function MobileNavigationHeader() {
  const { t } = useTranslation("nav")
  const { openMobile, toggleSidebar } = useSidebar()
  return (
    <header className="console-mobile-header flex flex-none items-center justify-between border-b bg-surface">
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
        <div className="console-mobile-tools flex items-center border rounded-md">
          <NavigationTools mobile />
        </div>
        <AccountMenu />
      </div>
    </header>
  )
}
