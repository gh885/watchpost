import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { settingsSectionLabel } from "#/layout/settings-nav.ts"
import { pageHead } from "#/shared/router/route.ts"
import { SettingsPlaceholder } from "#/shared/ui/SettingsPlaceholder.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/$section")({
  head: pageHead("nav:settings.scopes.project"),
  component: ProjectSectionRoute,
})

function ProjectSectionRoute() {
  const { projectId, section } = Route.useParams()
  const { t } = useTranslation("nav")
  return <SettingsPlaceholder title={settingsSectionLabel(t, "project", section, projectId)} />
}
