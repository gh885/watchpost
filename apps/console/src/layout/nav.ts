import { IconIssues } from "@sentry/icons/issues"
import { IconCompass } from "@sentry/icons/compass"
import { IconDashboard } from "@sentry/icons/dashboard"
import { IconSiren } from "@sentry/icons/siren"
import type { TFunction } from "i18next"
import type { IssueFeedView } from "#/domains/issues/search.ts"

export const SECTIONS = [
  { id: "issues", to: "/issues", icon: IconIssues },
  { id: "events", to: "/events", icon: IconCompass },
  { id: "dashboards", to: "/dashboards", icon: IconDashboard },
  { id: "monitors", to: "/monitors", icon: IconSiren },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"] | "settings"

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
