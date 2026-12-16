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

export const SETTINGS_SCOPES = [
  { id: "organization", icon: IconBuilding },
  { id: "project", icon: IconProject },
  { id: "account", icon: IconUser },
] as const

export type SettingsScope = (typeof SETTINGS_SCOPES)[number]["id"]

type NavEntry = readonly [id: string, label: string, href?: string | undefined, match?: "prefix"]

const makeGroup = (base: string) => (id: string, title: string, entries: readonly NavEntry[]) => ({
  id,
  title,
  items: entries.map(([itemId, label, href, match]) => ({
    id: itemId,
    label,
    href: href ?? `${base}/${itemId}`,
    match,
  })),
})

export function settingsGroups(t: TFunction<"nav">, scope: SettingsScope, projectId: string) {
  if (scope === "organization") {
    const g = makeGroup("/settings/organization")
    return [
      g("organization", t("nav:settings.scopes.organization"), [
        ["general", t("nav:settings.organization.general")],
        ["stats", t("nav:settings.organization.stats")],
        ["projects", t("nav:settings.organization.projects"), undefined, "prefix"],
        ["teams", t("nav:settings.organization.teams")],
        ["members", t("nav:settings.organization.members")],
        ["service-accounts", t("nav:settings.organization.serviceAccounts")],
        ["security-and-privacy", t("nav:settings.organization.securityAndPrivacy")],
        ["auth", t("nav:settings.organization.auth")],
        ["audit-log", t("nav:settings.organization.auditLog")],
        ["data-forwarding", t("nav:settings.organization.dataForwarding")],
        ["relay", t("nav:settings.organization.relay")],
        ["feature-flags", t("nav:settings.organization.featureFlags")],
      ]),
      g("seer", t("nav:settings.groups.seer"), [
        ["seer-autofix", t("nav:settings.organization.autofix")],
        ["seer-connectors", t("nav:settings.organization.connectors")],
        ["seer-advanced", t("nav:settings.organization.advancedSeer")],
      ]),
      g("integrations", t("nav:settings.groups.integrations"), [
        ["mcp-cli", t("nav:settings.organization.mcp")],
        ["integrations", t("nav:settings.organization.integrations")],
        ["repositories", t("nav:settings.organization.repositories")],
        ["custom-integrations", t("nav:settings.organization.customIntegrations")],
      ]),
      g("developer", t("nav:settings.groups.developer"), [
        ["auth-tokens", t("nav:settings.organization.organizationTokens")],
      ]),
      g("billing", t("nav:settings.groups.billing"), [
        ["subscription", t("nav:settings.organization.subscription")],
      ]),
    ]
  }
  if (scope === "account") {
    const g = makeGroup("/settings/account")
    return [
      g("account", t("nav:settings.scopes.account"), [
        ["details", t("nav:settings.account.details")],
        ["security", t("nav:settings.account.security")],
        ["notifications", t("nav:settings.account.notifications")],
        ["emails", t("nav:settings.account.emails")],
        ["subscriptions", t("nav:settings.account.subscriptions")],
        ["identities", t("nav:settings.account.identities")],
      ]),
      g("developer", t("nav:settings.groups.developer"), [
        ["tokens", t("nav:settings.account.tokens"), "/settings/account/api/auth-tokens"],
        ["oauth-applications", t("nav:settings.account.oauthApplications")],
      ]),
    ]
  }
  const base = `/settings/projects/${projectId}`
  const g = makeGroup(base)
  return [
    g("project", t("nav:settings.scopes.project"), [
      ["general", t("nav:settings.project.general"), base],
      ["teams", t("nav:settings.project.teams")],
      ["alerts", t("nav:settings.project.alerts")],
      ["tags", t("nav:settings.project.tags")],
      ["environments", t("nav:settings.project.environments")],
      ["ownership", t("nav:settings.project.ownership")],
      ["user-feedback", t("nav:settings.project.userFeedback")],
      ["toolbar", t("nav:settings.project.toolbar")],
    ]),
    g("processing", t("nav:settings.groups.processing"), [
      ["filters", t("nav:settings.project.filters")],
      ["security-and-privacy", t("nav:settings.project.securityAndPrivacy")],
      ["issue-grouping", t("nav:settings.project.issueGrouping")],
      ["debug-symbols", t("nav:settings.project.debugSymbols")],
      ["source-maps", t("nav:settings.project.sourceMaps")],
    ]),
    g("sdk", t("nav:settings.groups.sdk"), [
      ["keys", t("nav:settings.project.keys")],
      ["loader-script", t("nav:settings.project.loaderScript")],
      ["releases", t("nav:settings.project.releases")],
      ["security-headers", t("nav:settings.project.securityHeaders")],
    ]),
  ]
}

export const settingsScopeLabel = (t: TFunction<"nav">, scope: SettingsScope): string =>
  ({
    organization: t("nav:settings.scopes.organization"),
    project: t("nav:settings.scopes.project"),
    account: t("nav:settings.scopes.account"),
  })[scope]

export const settingsScopeOf = (pathname: string): SettingsScope =>
  pathname.startsWith("/settings/account")
    ? "account"
    : pathname.startsWith("/settings/projects")
      ? "project"
      : "organization"

export const settingsProjectIdOf = (pathname: string): string | undefined =>
  /^\/settings\/projects\/([^/]+)/.exec(pathname)?.[1]

export const settingsSectionLabel = (
  t: TFunction<"nav">,
  scope: SettingsScope,
  section: string,
  projectId: string,
): string =>
  settingsGroups(t, scope, projectId)
    .flatMap((g) => g.items)
    .find((i) => i.id === section)?.label ?? section

export const sectionLabel = (t: TFunction<"nav">, section: SectionId): string =>
  ({
    issues: t("sections.issues"),
    events: t("sections.explore"),
    dashboards: t("sections.dashboards"),
    monitors: t("sections.monitors"),
    settings: t("sections.settings"),
  })[section]

export const issueViewLabels = (t: TFunction<"nav">): Record<IssueFeedView, string> => ({
  feed: t("issues.feed"),
  errors: t("issues.errors"),
  metrics: t("issues.metrics"),
  warnings: t("issues.warnings"),
  feedback: t("issues.feedback"),
  autofix: t("issues.overview"),
  recent: t("issues.recent"),
  views: t("issues.views"),
})

export const resolveSection = (pathname: string): SectionId =>
  pathname.startsWith("/settings")
    ? "settings"
    : (SECTIONS.find((c) => pathname === c.to || pathname.startsWith(`${c.to}/`))?.id ?? "issues")
