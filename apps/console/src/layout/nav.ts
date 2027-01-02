import { IconCompass } from "@sentry/icons/compass"
import { IconDashboard } from "@sentry/icons/dashboard"
import { IconGraph } from "@sentry/icons/graph"
import { IconIssues } from "@sentry/icons/issues"
import { IconSiren } from "@sentry/icons/siren"
import { useMatches, type StaticDataRouteOption } from "@tanstack/react-router"
import type { TFunction } from "i18next"

import type { IssueFeedView } from "#/domains/issues/search/params.ts"

import type { SettingsScope } from "./settings-nav.ts"

export const SECTIONS = [
  { id: "issues", to: "/issues", icon: IconIssues },
  { id: "events", to: "/events", icon: IconCompass },
  { id: "performance", to: "/performance", icon: IconGraph },
  { id: "dashboards", to: "/dashboards", icon: IconDashboard },
  { id: "monitors", to: "/monitors", icon: IconSiren },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"] | "settings"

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

type NavLabel = (t: TFunction<"nav">) => string

const sectionLabels: Readonly<Record<SectionId, NavLabel>> = {
  issues: (t: TFunction<"nav">) => t("sections.issues"),
  events: (t: TFunction<"nav">) => t("sections.explore"),
  performance: (t: TFunction<"nav">) => t("sections.performance"),
  dashboards: (t: TFunction<"nav">) => t("sections.dashboards"),
  monitors: (t: TFunction<"nav">) => t("sections.monitors"),
  settings: (t: TFunction<"nav">) => t("sections.settings"),
}

export const sectionLabel = (t: TFunction<"nav">, section: SectionId): string =>
  sectionLabels[section](t)

const issueViewLabels: Readonly<Record<IssueFeedView, NavLabel>> = {
  feed: (t: TFunction<"nav">) => t("issues.feed"),
  errors: (t: TFunction<"nav">) => t("issues.errors"),
  metrics: (t: TFunction<"nav">) => t("issues.metrics"),
  warnings: (t: TFunction<"nav">) => t("issues.warnings"),
  feedback: (t: TFunction<"nav">) => t("issues.feedback"),
  autofix: (t: TFunction<"nav">) => t("issues.overview"),
  recent: (t: TFunction<"nav">) => t("issues.recent"),
  views: (t: TFunction<"nav">) => t("issues.views"),
}

export const issueViewLabel = (t: TFunction<"nav">, view: IssueFeedView): string =>
  issueViewLabels[view](t)
