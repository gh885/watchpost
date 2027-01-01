import type { ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { SettingsPlaceholder } from "@/components/settings-placeholder.tsx"

import { settingsSectionLabel } from "./settings-nav.ts"

export function SettingsSectionPlaceholder({
  scope,
  section,
  projectId,
}: {
  readonly scope: "account" | "organization" | "project"
  readonly section: string
  readonly projectId?: ProjectId
}) {
  const { t } = useTranslation("nav")
  return <SettingsPlaceholder title={settingsSectionLabel(t, scope, section, projectId)} />
}
