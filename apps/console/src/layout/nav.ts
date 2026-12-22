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
