import { IconArrow } from "@sentry/icons/arrow"
import { IconBroadcast } from "@sentry/icons/broadcast"
import { IconCircleDashed } from "@sentry/icons/circleDashed"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconLightning } from "@sentry/icons/lightning"
import { IconMenu } from "@sentry/icons/menu"
import { IconQuestion } from "@sentry/icons/question"
import { IconSearch } from "@sentry/icons/search"
import { IconSettings } from "@sentry/icons/settings"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { cn } from "cn"
import type { ComponentType, MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  toast,
  useSidebar,
  useTheme,
  type ThemePreference,
} from "@/index.ts"

import { LocaleSwitcher } from "./LocaleSwitcher.tsx"
import {
  resolveSection,
  sectionLabel,
  SECTIONS,
  SETTINGS_SCOPES,
  settingsProjectIdOf,
  settingsScopeLabel,
  settingsScopeOf,
} from "./nav.ts"

const RAIL_LINK =
  "console-rail-link flex h-15 min-w-0 flex-none flex-col items-center gap-1 rounded-2xs px-1 pt-1 pb-2 text-muted-foreground no-underline"
const AVATAR_BTN =
  "flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-md border text-base font-medium shadow-popup"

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
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const section = resolveSection(pathname)
  const { isMobile, openMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const navigate = useNavigate()
  const { organizationId, organizations } = useActiveOrganization()
  const projects = useProjects(undefined, { autoSelect: false })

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
  const go = (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    closeDrawer()
    void navigate({ href })
  }
  const projectId = settingsProjectIdOf(pathname) ?? projects.projects[0]?.projectId
  const activeScope = settingsScopeOf(pathname)
  const scopeHrefs = {
    organization: "/settings/organization/projects",
    account: "/settings/account/api/auth-tokens",
    project:
      projectId === undefined
        ? "/settings/organization/projects"
        : `/settings/projects/${projectId}`,
  }

  return (
    <nav
      aria-label={t("aria.main")}
      className="z-20 flex h-full w-rail flex-none flex-col items-center border-r bg-card"
    >
      <div className="flex h-header w-full flex-none items-center justify-center border-b">
        {section === "settings" ? (
          <a
            href="/issues"
            aria-label={t("actions.backToApp")}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
            onClick={go("/issues")}
          >
            <IconArrow direction="left" aria-hidden="true" className="size-4" />
          </a>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className={cn(AVATAR_BTN, "bg-brand-accent text-on-vibrant")}
                  aria-label={t("actions.organization")}
                />
              }
            >
              {orgName.slice(0, 1).toUpperCase()}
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
      <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-contain p-1">
        {section === "settings"
          ? SETTINGS_SCOPES.map(({ id, icon }) => {
              const label = settingsScopeLabel(t, id)
              const active = id === activeScope
              return (
                <a
                  key={id}
                  href={scopeHrefs[id]}
                  aria-current={active ? "page" : undefined}
                  data-active={active}
                  className={RAIL_LINK}
                  onClick={go(scopeHrefs[id])}
                >
                  {railBody(icon, label)}
                </a>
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
      onClick: () => document.getElementById("issue-search")?.focus(),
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
          side={mobile ? undefined : isMobile ? "bottom" : "right"}
          align={mobile || !isMobile ? "end" : "center"}
          className={mobile ? undefined : "min-w-50"}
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
  const { preference, setTheme } = useTheme()
  const { isMobile } = useSidebar()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const email = authClient.useSession().data?.user.email
  const themeOptions: readonly { readonly value: ThemePreference; readonly label: string }[] = [
    { value: "system", label: t("theme.system") },
    { value: "light", label: t("theme.light") },
    { value: "dark", label: t("theme.dark") },
  ]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(AVATAR_BTN, "bg-brand-user text-on-vibrant-light")}
            aria-label={t("actions.account")}
          />
        }
      >
        {(email ?? "W").slice(0, 1).toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? "bottom" : "right"}
        align={isMobile ? "center" : "end"}
        className="min-w-50"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{email ?? t("actions.account")}</DropdownMenuLabel>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t("theme.label")}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={preference}
                onValueChange={(value: unknown) => {
                  if (value === "system" || value === "light" || value === "dark") setTheme(value)
                }}
              >
                {themeOptions.map((option) => (
                  <DropdownMenuRadioItem key={option.value} value={option.value}>
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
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
