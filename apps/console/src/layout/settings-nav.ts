import { IconBuilding } from "@sentry/icons/building"
import { IconProject } from "@sentry/icons/project"
import { IconUser } from "@sentry/icons/user"
import { linkOptions } from "@tanstack/react-router"
import type { ProjectId } from "@watchpost/contract"
import type { TFunction } from "i18next"

export const SETTINGS_SCOPES = [
  { id: "organization", icon: IconBuilding },
  { id: "project", icon: IconProject },
  { id: "account", icon: IconUser },
] as const

export type SettingsScope = (typeof SETTINGS_SCOPES)[number]["id"]

type OrganizationRoute =
  | "/settings/organization/stats"
  | "/settings/organization/projects"
  | "/settings/organization/audit-log"

type AccountRoute = "/settings/account/api/auth-tokens"

type ProjectRoute =
  | "/settings/projects/$projectId"
  | "/settings/projects/$projectId/quotas"
  | "/settings/projects/$projectId/teams"
  | "/settings/projects/$projectId/alerts"
  | "/settings/projects/$projectId/filters"
  | "/settings/projects/$projectId/source-maps"
  | "/settings/projects/$projectId/keys"

type SectionItem = {
  readonly id: string
  readonly label: (t: TFunction<"nav">) => string
}

type RouteItem<Route extends string> = SectionItem & {
  readonly route: Route
  readonly exact?: boolean
}

type GroupDefinition<Item extends SectionItem> = {
  readonly id: string
  readonly title: (t: TFunction<"nav">) => string
  readonly items: readonly Item[]
}

const ORGANIZATION_GROUPS: readonly GroupDefinition<SectionItem | RouteItem<OrganizationRoute>>[] =
  [
    {
      id: "organization",
      title: (t) => t("nav:settings.scopes.organization"),
      items: [
        { id: "general", label: (t) => t("nav:settings.organization.general") },
        {
          id: "stats",
          label: (t) => t("nav:settings.organization.stats"),
          route: "/settings/organization/stats",
          exact: true,
        },
        {
          id: "projects",
          label: (t) => t("nav:settings.organization.projects"),
          route: "/settings/organization/projects",
          exact: false,
        },
        { id: "teams", label: (t) => t("nav:settings.organization.teams") },
        { id: "members", label: (t) => t("nav:settings.organization.members") },
        {
          id: "service-accounts",
          label: (t) => t("nav:settings.organization.serviceAccounts"),
        },
        {
          id: "security-and-privacy",
          label: (t) => t("nav:settings.organization.securityAndPrivacy"),
        },
        { id: "auth", label: (t) => t("nav:settings.organization.auth") },
        {
          id: "audit-log",
          label: (t) => t("nav:settings.organization.auditLog"),
          route: "/settings/organization/audit-log",
          exact: true,
        },
        {
          id: "data-forwarding",
          label: (t) => t("nav:settings.organization.dataForwarding"),
        },
        { id: "relay", label: (t) => t("nav:settings.organization.relay") },
        { id: "feature-flags", label: (t) => t("nav:settings.organization.featureFlags") },
      ],
    },
    {
      id: "seer",
      title: (t) => t("nav:settings.groups.seer"),
      items: [
        { id: "seer-autofix", label: (t) => t("nav:settings.organization.autofix") },
        { id: "seer-connectors", label: (t) => t("nav:settings.organization.connectors") },
        { id: "seer-advanced", label: (t) => t("nav:settings.organization.advancedSeer") },
      ],
    },
    {
      id: "integrations",
      title: (t) => t("nav:settings.groups.integrations"),
      items: [
        { id: "mcp-cli", label: (t) => t("nav:settings.organization.mcp") },
        { id: "integrations", label: (t) => t("nav:settings.organization.integrations") },
        { id: "repositories", label: (t) => t("nav:settings.organization.repositories") },
        {
          id: "custom-integrations",
          label: (t) => t("nav:settings.organization.customIntegrations"),
        },
      ],
    },
    {
      id: "developer",
      title: (t) => t("nav:settings.groups.developer"),
      items: [
        { id: "auth-tokens", label: (t) => t("nav:settings.organization.organizationTokens") },
      ],
    },
    {
      id: "billing",
      title: (t) => t("nav:settings.groups.billing"),
      items: [{ id: "subscription", label: (t) => t("nav:settings.organization.subscription") }],
    },
  ]

const ACCOUNT_GROUPS: readonly GroupDefinition<SectionItem | RouteItem<AccountRoute>>[] = [
  {
    id: "account",
    title: (t) => t("nav:settings.scopes.account"),
    items: [
      { id: "details", label: (t) => t("nav:settings.account.details") },
      { id: "security", label: (t) => t("nav:settings.account.security") },
      { id: "notifications", label: (t) => t("nav:settings.account.notifications") },
      { id: "emails", label: (t) => t("nav:settings.account.emails") },
      { id: "subscriptions", label: (t) => t("nav:settings.account.subscriptions") },
      { id: "identities", label: (t) => t("nav:settings.account.identities") },
    ],
  },
  {
    id: "developer",
    title: (t) => t("nav:settings.groups.developer"),
    items: [
      {
        id: "tokens",
        label: (t) => t("nav:settings.account.tokens"),
        route: "/settings/account/api/auth-tokens",
        exact: true,
      },
      {
        id: "oauth-applications",
        label: (t) => t("nav:settings.account.oauthApplications"),
      },
    ],
  },
]

const PROJECT_GROUPS: readonly GroupDefinition<SectionItem | RouteItem<ProjectRoute>>[] = [
  {
    id: "project",
    title: (t) => t("nav:settings.scopes.project"),
    items: [
      {
        id: "general",
        label: (t) => t("nav:settings.project.general"),
        route: "/settings/projects/$projectId",
        exact: true,
      },
      {
        id: "quotas",
        label: (t) => t("nav:settings.project.quotas"),
        route: "/settings/projects/$projectId/quotas",
        exact: true,
      },
      {
        id: "teams",
        label: (t) => t("nav:settings.project.teams"),
        route: "/settings/projects/$projectId/teams",
        exact: true,
      },
      {
        id: "alerts",
        label: (t) => t("nav:settings.project.alerts"),
        route: "/settings/projects/$projectId/alerts",
        exact: true,
      },
      { id: "tags", label: (t) => t("nav:settings.project.tags") },
      { id: "environments", label: (t) => t("nav:settings.project.environments") },
      { id: "ownership", label: (t) => t("nav:settings.project.ownership") },
      { id: "user-feedback", label: (t) => t("nav:settings.project.userFeedback") },
      { id: "toolbar", label: (t) => t("nav:settings.project.toolbar") },
    ],
  },
  {
    id: "processing",
    title: (t) => t("nav:settings.groups.processing"),
    items: [
      {
        id: "filters",
        label: (t) => t("nav:settings.project.filters"),
        route: "/settings/projects/$projectId/filters",
        exact: true,
      },
      {
        id: "security-and-privacy",
        label: (t) => t("nav:settings.project.securityAndPrivacy"),
      },
      { id: "issue-grouping", label: (t) => t("nav:settings.project.issueGrouping") },
      { id: "debug-symbols", label: (t) => t("nav:settings.project.debugSymbols") },
      {
        id: "source-maps",
        label: (t) => t("nav:settings.project.sourceMaps"),
        route: "/settings/projects/$projectId/source-maps",
        exact: false,
      },
    ],
  },
  {
    id: "sdk",
    title: (t) => t("nav:settings.groups.sdk"),
    items: [
      {
        id: "keys",
        label: (t) => t("nav:settings.project.keys"),
        route: "/settings/projects/$projectId/keys",
        exact: true,
      },
      { id: "loader-script", label: (t) => t("nav:settings.project.loaderScript") },
      { id: "releases", label: (t) => t("nav:settings.project.releases") },
      { id: "security-headers", label: (t) => t("nav:settings.project.securityHeaders") },
    ],
  },
]

const isRouteItem = <Route extends string>(
  item: SectionItem | RouteItem<Route>,
): item is RouteItem<Route> => "route" in item

const organizationLink = (item: SectionItem | RouteItem<OrganizationRoute>) => {
  if (!isRouteItem(item)) {
    return linkOptions({
      to: "/settings/organization/$section",
      params: { section: item.id },
      activeOptions: { exact: true },
    })
  }
  switch (item.route) {
    case "/settings/organization/stats":
      return linkOptions({ to: item.route, activeOptions: { exact: true } })
    case "/settings/organization/projects":
      return linkOptions({ to: item.route, activeOptions: { exact: false } })
    case "/settings/organization/audit-log":
      return linkOptions({ to: item.route, activeOptions: { exact: true } })
    default:
      return item.route satisfies never
  }
}

const accountLink = (item: SectionItem | RouteItem<AccountRoute>) => {
  if (!isRouteItem(item)) {
    return linkOptions({
      to: "/settings/account/$section",
      params: { section: item.id },
      activeOptions: { exact: true },
    })
  }
  return linkOptions({ to: item.route, activeOptions: { exact: true } })
}

const projectLink = (projectId: ProjectId, item: SectionItem | RouteItem<ProjectRoute>) => {
  if (!isRouteItem(item)) {
    return linkOptions({
      to: "/settings/projects/$projectId/$section",
      params: { projectId, section: item.id },
      activeOptions: { exact: true },
    })
  }
  switch (item.route) {
    case "/settings/projects/$projectId":
      return linkOptions({
        to: item.route,
        params: { projectId },
        activeOptions: { exact: true },
      })
    case "/settings/projects/$projectId/quotas":
    case "/settings/projects/$projectId/teams":
    case "/settings/projects/$projectId/alerts":
    case "/settings/projects/$projectId/filters":
    case "/settings/projects/$projectId/keys":
      return linkOptions({
        to: item.route,
        params: { projectId },
        activeOptions: { exact: true },
      })
    case "/settings/projects/$projectId/source-maps":
      return linkOptions({
        to: item.route,
        params: { projectId },
        activeOptions: { exact: false },
      })
    default:
      return item.route satisfies never
  }
}

export function settingsGroups(
  t: TFunction<"nav">,
  scope: SettingsScope,
  projectId: ProjectId | undefined,
) {
  if (scope === "organization") {
    return ORGANIZATION_GROUPS.map((group) => ({
      id: group.id,
      title: group.title(t),
      items: group.items.map((item) => ({
        id: item.id,
        label: item.label(t),
        link: organizationLink(item),
      })),
    }))
  }
  if (scope === "account") {
    return ACCOUNT_GROUPS.map((group) => ({
      id: group.id,
      title: group.title(t),
      items: group.items.map((item) => ({
        id: item.id,
        label: item.label(t),
        link: accountLink(item),
      })),
    }))
  }
  if (projectId === undefined) return []
  return PROJECT_GROUPS.map((group) => ({
    id: group.id,
    title: group.title(t),
    items: group.items.map((item) => ({
      id: item.id,
      label: item.label(t),
      link: projectLink(projectId, item),
    })),
  }))
}

export const hasSettingsSection = (scope: SettingsScope, section: string): boolean => {
  if (scope === "organization") {
    return ORGANIZATION_GROUPS.some((group) =>
      group.items.some((item) => item.id === section && !isRouteItem(item)),
    )
  }
  if (scope === "account") {
    return ACCOUNT_GROUPS.some((group) =>
      group.items.some((item) => item.id === section && !isRouteItem(item)),
    )
  }
  return PROJECT_GROUPS.some((group) =>
    group.items.some((item) => item.id === section && !isRouteItem(item)),
  )
}

export const settingsScopeLabel = (t: TFunction<"nav">, scope: SettingsScope): string => {
  switch (scope) {
    case "organization":
      return t("nav:settings.scopes.organization")
    case "project":
      return t("nav:settings.scopes.project")
    case "account":
      return t("nav:settings.scopes.account")
    default:
      return scope satisfies never
  }
}

export const settingsSectionLabel = (
  t: TFunction<"nav">,
  scope: SettingsScope,
  section: string,
  projectId?: ProjectId,
): string => {
  for (const group of settingsGroups(t, scope, projectId)) {
    for (const item of group.items) {
      if (item.id === section) return item.label
    }
  }
  return section
}
