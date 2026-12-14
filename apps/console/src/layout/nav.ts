import { IconBuilding } from "@sentry/icons/building"
import { IconCompass } from "@sentry/icons/compass"
import { IconDashboard } from "@sentry/icons/dashboard"
import { IconIssues } from "@sentry/icons/issues"
import { IconProject } from "@sentry/icons/project"
import { IconSiren } from "@sentry/icons/siren"
import { IconUser } from "@sentry/icons/user"
import type { TFunction } from "i18next"

import type { IssueFeedView } from "#/domains/issues/search.ts"

export const SECTIONS = [
  { id: "issues", to: "/issues", icon: IconIssues },
  { id: "events", to: "/events", icon: IconCompass },
  { id: "dashboards", to: "/dashboards", icon: IconDashboard },
  { id: "monitors", to: "/monitors", icon: IconSiren },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"] | "settings"

export const EXPLORE_SECTIONS = [
  { id: "errors", to: "/events", label: (t: TFunction<"nav">) => t("explore.errors") },
  { id: "releases", to: "/events/releases", label: (t: TFunction<"nav">) => t("explore.releases") },
] as const

export type SettingsScope = "organization" | "project" | "account"

export type SettingsNavItem = {
  readonly id: string
  readonly label: (t: TFunction<"nav">) => string
  readonly href: string
  readonly match?: "prefix"
}

export type SettingsNavGroup = {
  readonly id: string
  readonly title: (t: TFunction<"nav">) => string
  readonly items: readonly SettingsNavItem[]
}

const organizationSection = (
  section: string,
  label: (t: TFunction<"nav">) => string,
): SettingsNavItem => ({
  id: section,
  label,
  href: `/settings/organization/${section}`,
})

const projectSection = (
  projectId: string,
  section: string,
  label: (t: TFunction<"nav">) => string,
): SettingsNavItem => ({
  id: section,
  label,
  href: `/settings/projects/${projectId}/${section}`,
})

const accountSection = (
  section: string,
  label: (t: TFunction<"nav">) => string,
): SettingsNavItem => ({
  id: section,
  label,
  href: `/settings/account/${section}`,
})

const ORGANIZATION_SETTINGS_NAV: readonly SettingsNavGroup[] = [
  {
    id: "organization",
    title: (t) => t("nav:settings.scopes.organization"),
    items: [
      organizationSection("general", (t) => t("nav:settings.organization.general")),
      organizationSection("stats", (t) => t("nav:settings.organization.stats")),
      {
        id: "projects",
        label: (t) => t("nav:settings.organization.projects"),
        href: "/settings/organization/projects",
        match: "prefix",
      },
      organizationSection("teams", (t) => t("nav:settings.organization.teams")),
      organizationSection("members", (t) => t("nav:settings.organization.members")),
      organizationSection("service-accounts", (t) =>
        t("nav:settings.organization.serviceAccounts"),
      ),
      organizationSection("security-and-privacy", (t) =>
        t("nav:settings.organization.securityAndPrivacy"),
      ),
      organizationSection("auth", (t) => t("nav:settings.organization.auth")),
      organizationSection("audit-log", (t) => t("nav:settings.organization.auditLog")),
      organizationSection("data-forwarding", (t) => t("nav:settings.organization.dataForwarding")),
      organizationSection("relay", (t) => t("nav:settings.organization.relay")),
      organizationSection("feature-flags", (t) => t("nav:settings.organization.featureFlags")),
    ],
  },
  {
    id: "seer",
    title: (t) => t("nav:settings.groups.seer"),
    items: [
      organizationSection("seer-autofix", (t) => t("nav:settings.organization.autofix")),
      organizationSection("seer-connectors", (t) => t("nav:settings.organization.connectors")),
      organizationSection("seer-advanced", (t) => t("nav:settings.organization.advancedSeer")),
    ],
  },
  {
    id: "integrations",
    title: (t) => t("nav:settings.groups.integrations"),
    items: [
      organizationSection("mcp-cli", (t) => t("nav:settings.organization.mcp")),
      organizationSection("integrations", (t) => t("nav:settings.organization.integrations")),
      organizationSection("repositories", (t) => t("nav:settings.organization.repositories")),
      organizationSection("custom-integrations", (t) =>
        t("nav:settings.organization.customIntegrations"),
      ),
    ],
  },
  {
    id: "developer",
    title: (t) => t("nav:settings.groups.developer"),
    items: [
      organizationSection("auth-tokens", (t) => t("nav:settings.organization.organizationTokens")),
    ],
  },
  {
    id: "billing",
    title: (t) => t("nav:settings.groups.billing"),
    items: [
      organizationSection("subscription", (t) => t("nav:settings.organization.subscription")),
    ],
  },
]

function projectSettingsNav(projectId: string): readonly SettingsNavGroup[] {
  return [
    {
      id: "project",
      title: (t) => t("nav:settings.scopes.project"),
      items: [
        {
          id: "general",
          label: (t) => t("nav:settings.project.general"),
          href: `/settings/projects/${projectId}`,
        },
        {
          id: "teams",
          label: (t) => t("nav:settings.project.teams"),
          href: `/settings/projects/${projectId}/teams`,
        },
        projectSection(projectId, "alerts", (t) => t("nav:settings.project.alerts")),
        projectSection(projectId, "tags", (t) => t("nav:settings.project.tags")),
        projectSection(projectId, "environments", (t) => t("nav:settings.project.environments")),
        projectSection(projectId, "ownership", (t) => t("nav:settings.project.ownership")),
        projectSection(projectId, "user-feedback", (t) => t("nav:settings.project.userFeedback")),
        projectSection(projectId, "toolbar", (t) => t("nav:settings.project.toolbar")),
      ],
    },
    {
      id: "processing",
      title: (t) => t("nav:settings.groups.processing"),
      items: [
        projectSection(projectId, "filters", (t) => t("nav:settings.project.filters")),
        projectSection(projectId, "security-and-privacy", (t) =>
          t("nav:settings.project.securityAndPrivacy"),
        ),
        projectSection(projectId, "issue-grouping", (t) => t("nav:settings.project.issueGrouping")),
        projectSection(projectId, "debug-symbols", (t) => t("nav:settings.project.debugSymbols")),
        projectSection(projectId, "source-maps", (t) => t("nav:settings.project.sourceMaps")),
      ],
    },
    {
      id: "sdk",
      title: (t) => t("nav:settings.groups.sdk"),
      items: [
        {
          id: "keys",
          label: (t) => t("nav:settings.project.keys"),
          href: `/settings/projects/${projectId}/keys`,
        },
        projectSection(projectId, "loader-script", (t) => t("nav:settings.project.loaderScript")),
        projectSection(projectId, "releases", (t) => t("nav:settings.project.releases")),
        projectSection(projectId, "security-headers", (t) =>
          t("nav:settings.project.securityHeaders"),
        ),
      ],
    },
  ]
}

const ACCOUNT_SETTINGS_NAV: readonly SettingsNavGroup[] = [
  {
    id: "account",
    title: (t) => t("nav:settings.scopes.account"),
    items: [
      accountSection("details", (t) => t("nav:settings.account.details")),
      accountSection("security", (t) => t("nav:settings.account.security")),
      accountSection("notifications", (t) => t("nav:settings.account.notifications")),
      accountSection("emails", (t) => t("nav:settings.account.emails")),
      accountSection("subscriptions", (t) => t("nav:settings.account.subscriptions")),
      accountSection("identities", (t) => t("nav:settings.account.identities")),
    ],
  },
  {
    id: "developer",
    title: (t) => t("nav:settings.groups.developer"),
    items: [
      {
        id: "tokens",
        label: (t) => t("nav:settings.account.tokens"),
        href: "/settings/account/api/auth-tokens",
      },
      accountSection("oauth-applications", (t) => t("nav:settings.account.oauthApplications")),
    ],
  },
]

export const SETTINGS_SCOPES = [
  { id: "organization", icon: IconBuilding },
  { id: "project", icon: IconProject },
  { id: "account", icon: IconUser },
] as const

export function settingsScopeLabel(t: TFunction<"nav">, scope: SettingsScope): string {
  return {
    organization: t("nav:settings.scopes.organization"),
    project: t("nav:settings.scopes.project"),
    account: t("nav:settings.scopes.account"),
  }[scope]
}

export function settingsScopeOf(pathname: string): SettingsScope {
  if (pathname.startsWith("/settings/account")) return "account"
  if (pathname.startsWith("/settings/projects")) return "project"
  return "organization"
}

export function settingsProjectIdOf(pathname: string): string | undefined {
  return /^\/settings\/projects\/([^/]+)/.exec(pathname)?.[1]
}

export function settingsGroups(
  scope: SettingsScope,
  projectId: string,
): readonly SettingsNavGroup[] {
  if (scope === "organization") return ORGANIZATION_SETTINGS_NAV
  if (scope === "account") return ACCOUNT_SETTINGS_NAV
  return projectSettingsNav(projectId)
}

export function settingsSectionLabel(
  t: TFunction<"nav">,
  scope: SettingsScope,
  section: string,
  projectId: string,
): string {
  for (const group of settingsGroups(scope, projectId)) {
    for (const item of group.items) {
      if (item.id === section) return item.label(t)
    }
  }
  return section
}

export function sectionLabel(t: TFunction<"nav">, section: SectionId): string {
  return {
    issues: t("sections.issues"),
    events: t("sections.explore"),
    dashboards: t("sections.dashboards"),
    monitors: t("sections.monitors"),
    settings: t("sections.settings"),
  }[section]
}

export function issueViewLabels(t: TFunction<"nav">): Record<IssueFeedView, string> {
  return {
    feed: t("issues.feed"),
    errors: t("issues.errors"),
    metrics: t("issues.metrics"),
    warnings: t("issues.warnings"),
    feedback: t("issues.feedback"),
    autofix: t("issues.overview"),
    recent: t("issues.recent"),
    views: t("issues.views"),
  }
}

export function resolveSection(pathname: string): SectionId {
  if (pathname.startsWith("/settings")) return "settings"
  return (
    SECTIONS.find(
      (candidate) => pathname === candidate.to || pathname.startsWith(`${candidate.to}/`),
    )?.id ?? "issues"
  )
}
