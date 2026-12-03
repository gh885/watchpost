import { ActivityIcon, BugIcon, SettingsIcon } from "lucide-react"
import type { TFunction } from "i18next"

import type { IssueStatus } from "#/domains/issues/model.ts"

export const ISSUE_VIEWS = [
  undefined,
  "unresolved",
  "resolved",
  "ignored",
] as const satisfies ReadonlyArray<IssueStatus | undefined>

export const SECTIONS = [
  { id: "issues", to: "/issues", icon: BugIcon },
  { id: "events", to: "/events", icon: ActivityIcon },
  { id: "settings", to: "/settings", icon: SettingsIcon },
] as const

export type SectionId = (typeof SECTIONS)[number]["id"]

export function sectionLabel(t: TFunction<"nav">, section: SectionId): string {
  switch (section) {
    case "issues":
      return t("sections.issues")
    case "events":
      return t("sections.events")
    case "settings":
      return t("sections.settings")
  }
}

export function viewLabel(t: TFunction<"nav">, status: IssueStatus | undefined): string {
  switch (status) {
    case "unresolved":
      return t("views.unresolved")
    case "resolved":
      return t("views.resolved")
    case "ignored":
      return t("views.ignored")
    default:
      return t("views.all")
  }
}

export function resolveSection(pathname: string): SectionId {
  const section = SECTIONS.find(
    (candidate) => pathname === candidate.to || pathname.startsWith(`${candidate.to}/`),
  )

  return section?.id ?? "issues"
}
