import { IconBuilding } from "@sentry/icons/building"
import { IconCompass } from "@sentry/icons/compass"
import { IconDashboard } from "@sentry/icons/dashboard"
import { IconGraph } from "@sentry/icons/graph"
import { IconIssues } from "@sentry/icons/issues"
import { IconProject } from "@sentry/icons/project"
import { IconSiren } from "@sentry/icons/siren"
import { IconUser } from "@sentry/icons/user"
import { linkOptions, useMatches, type StaticDataRouteOption } from "@tanstack/react-router"
import type { TFunction } from "i18next"

import type { IssueFeedView } from "#/domains/issues/search/params.ts"

export const SECTIONS = [
  { id: "issues", to: "/issues", icon: IconIssues },
  { id: "events", to: "/events", icon: IconCompass },
  { id: "performance", to: "/performance", icon: IconGraph },
  { id: "dashboards", to: "/dashboards", icon: IconDashboard },
  { id: "monitors", to: "/monitors", icon: IconSiren },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"] | "settings"

export const SETTINGS_SCOPES = [
  { id: "organization", icon: IconBuilding },
  { id: "project", icon: IconProject },
  { id: "account", icon: IconUser },
] as const

export type SettingsScope = (typeof SETTINGS_SCOPES)[number]["id"]

const orgSection = (id: string, label: string) => ({
  id,
  label,
  link: linkOptions({
    to: "/settings/organization/$section",
    params: { section: id },
    activeOptions: { exact: true },
  }),
})

const accountSection = (id: string, label: string) => ({
  id,
  label,
  link: linkOptions({
    to: "/settings/account/$section",
    params: { section: id },
    activeOptions: { exact: true },
  }),
})

const projectSection = (projectId: string, id: string, label: string) => ({
  id,
  label,
  link: linkOptions({
    to: "/settings/projects/$projectId/$section",
    params: { projectId, section: id },
    activeOptions: { exact: true },
  }),
})

export function settingsGroups(t: TFunction<"nav">, scope: SettingsScope, projectId: string) {
  if (scope === "organization") {
    return [
      {
        id: "organization",
        title: t("nav:settings.scopes.organization"),
        items: [
          orgSection("general", t("nav:settings.organization.general")),
          {
            id: "stats",
            label: t("nav:settings.organization.stats"),
            link: linkOptions({
              to: "/settings/organization/stats",
              activeOptions: { exact: true },
            }),
          },
          {
            id: "projects",
            label: t("nav:settings.organization.projects"),
            link: linkOptions({
              to: "/settings/organization/projects",
              activeOptions: { exact: false },
            }),
          },
          orgSection("teams", t("nav:settings.organization.teams")),
          orgSection("members", t("nav:settings.organization.members")),
          orgSection("service-accounts", t("nav:settings.organization.serviceAccounts")),
          orgSection("security-and-privacy", t("nav:settings.organization.securityAndPrivacy")),
          orgSection("auth", t("nav:settings.organization.auth")),
          orgSection("audit-log", t("nav:settings.organization.auditLog")),
          orgSection("data-forwarding", t("nav:settings.organization.dataForwarding")),
          orgSection("relay", t("nav:settings.organization.relay")),
          orgSection("feature-flags", t("nav:settings.organization.featureFlags")),
        ],
      },
      {
        id: "seer",
        title: t("nav:settings.groups.seer"),
        items: [
          orgSection("seer-autofix", t("nav:settings.organization.autofix")),
          orgSection("seer-connectors", t("nav:settings.organization.connectors")),
          orgSection("seer-advanced", t("nav:settings.organization.advancedSeer")),
        ],
      },
      {
        id: "integrations",
        title: t("nav:settings.groups.integrations"),
        items: [
          orgSection("mcp-cli", t("nav:settings.organization.mcp")),
          orgSection("integrations", t("nav:settings.organization.integrations")),
          orgSection("repositories", t("nav:settings.organization.repositories")),
          orgSection("custom-integrations", t("nav:settings.organization.customIntegrations")),
        ],
      },
      {
        id: "developer",
        title: t("nav:settings.groups.developer"),
        items: [orgSection("auth-tokens", t("nav:settings.organization.organizationTokens"))],
      },
      {
        id: "billing",
        title: t("nav:settings.groups.billing"),
        items: [orgSection("subscription", t("nav:settings.organization.subscription"))],
      },
    ]
  }
  if (scope === "account") {
    return [
      {
        id: "account",
        title: t("nav:settings.scopes.account"),
        items: [
          accountSection("details", t("nav:settings.account.details")),
          accountSection("security", t("nav:settings.account.security")),
          accountSection("notifications", t("nav:settings.account.notifications")),
          accountSection("emails", t("nav:settings.account.emails")),
          accountSection("subscriptions", t("nav:settings.account.subscriptions")),
          accountSection("identities", t("nav:settings.account.identities")),
        ],
      },
      {
        id: "developer",
        title: t("nav:settings.groups.developer"),
        items: [
          {
            id: "tokens",
            label: t("nav:settings.account.tokens"),
            link: linkOptions({
              to: "/settings/account/api/auth-tokens",
              activeOptions: { exact: true },
            }),
          },
          accountSection("oauth-applications", t("nav:settings.account.oauthApplications")),
        ],
      },
    ]
  }
  return [
    {
      id: "project",
      title: t("nav:settings.scopes.project"),
      items: [
        {
          id: "general",
          label: t("nav:settings.project.general"),
          link: linkOptions({
            to: "/settings/projects/$projectId",
            params: { projectId },
            activeOptions: { exact: true },
          }),
        },
        {
          id: "quotas",
          label: t("nav:settings.project.quotas"),
          link: linkOptions({
            to: "/settings/projects/$projectId/quotas",
            params: { projectId },
            activeOptions: { exact: true },
          }),
        },
        {
          id: "teams",
          label: t("nav:settings.project.teams"),
          link: linkOptions({
            to: "/settings/projects/$projectId/teams",
            params: { projectId },
            activeOptions: { exact: true },
          }),
        },
        {
          id: "alerts",
          label: t("nav:settings.project.alerts"),
          link: linkOptions({
            to: "/settings/projects/$projectId/alerts",
            params: { projectId },
            activeOptions: { exact: true },
          }),
        },
        projectSection(projectId, "tags", t("nav:settings.project.tags")),
        projectSection(projectId, "environments", t("nav:settings.project.environments")),
        projectSection(projectId, "ownership", t("nav:settings.project.ownership")),
        projectSection(projectId, "user-feedback", t("nav:settings.project.userFeedback")),
        projectSection(projectId, "toolbar", t("nav:settings.project.toolbar")),
      ],
    },
    {
      id: "processing",
      title: t("nav:settings.groups.processing"),
      items: [
        projectSection(projectId, "filters", t("nav:settings.project.filters")),
        projectSection(
          projectId,
          "security-and-privacy",
          t("nav:settings.project.securityAndPrivacy"),
        ),
        projectSection(projectId, "issue-grouping", t("nav:settings.project.issueGrouping")),
        projectSection(projectId, "debug-symbols", t("nav:settings.project.debugSymbols")),
        {
          id: "source-maps",
          label: t("nav:settings.project.sourceMaps"),
          link: linkOptions({
            to: "/settings/projects/$projectId/source-maps",
            params: { projectId },
            activeOptions: { exact: false },
          }),
        },
      ],
    },
    {
      id: "sdk",
      title: t("nav:settings.groups.sdk"),
      items: [
        {
          id: "keys",
          label: t("nav:settings.project.keys"),
          link: linkOptions({
            to: "/settings/projects/$projectId/keys",
            params: { projectId },
            activeOptions: { exact: true },
          }),
        },
        projectSection(projectId, "loader-script", t("nav:settings.project.loaderScript")),
        projectSection(projectId, "releases", t("nav:settings.project.releases")),
        projectSection(projectId, "security-headers", t("nav:settings.project.securityHeaders")),
      ],
    },
  ]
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

function findStaticData<T>(
  matches: readonly { readonly staticData: StaticDataRouteOption }[],
  pick: (staticData: StaticDataRouteOption) => T | undefined,
  fallback: T,
): T {
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const match = matches[i]
    if (match === undefined) continue
    const value = pick(match.staticData)
    if (value !== undefined) return value
  }
  return fallback
}

export function useActiveSection(): SectionId {
  return useMatches({
    select: (matches) => findStaticData(matches, (data) => data.section, "issues"),
  })
}

export function useActiveSettingsScope(): SettingsScope {
  return useMatches({
    select: (matches) => findStaticData(matches, (data) => data.settingsScope, "organization"),
  })
}

export const settingsSectionLabel = (
  t: TFunction<"nav">,
  scope: SettingsScope,
  section: string,
  projectId: string,
): string => {
  for (const group of settingsGroups(t, scope, projectId)) {
    for (const item of group.items) {
      if (item.id === section) return item.label
    }
  }
  return section
}

export const sectionLabel = (t: TFunction<"nav">, section: SectionId): string => {
  switch (section) {
    case "issues":
      return t("sections.issues")
    case "events":
      return t("sections.explore")
    case "performance":
      return t("sections.performance")
    case "dashboards":
      return t("sections.dashboards")
    case "monitors":
      return t("sections.monitors")
    case "settings":
      return t("sections.settings")
    default:
      return section satisfies never
  }
}

export const issueViewLabel = (t: TFunction<"nav">, view: IssueFeedView): string => {
  switch (view) {
    case "feed":
      return t("issues.feed")
    case "errors":
      return t("issues.errors")
    case "metrics":
      return t("issues.metrics")
    case "warnings":
      return t("issues.warnings")
    case "feedback":
      return t("issues.feedback")
    case "autofix":
      return t("issues.overview")
    case "recent":
      return t("issues.recent")
    case "views":
      return t("issues.views")
    default:
      return view satisfies never
  }
}
