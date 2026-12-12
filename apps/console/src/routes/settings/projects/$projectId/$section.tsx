import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { pageTitle } from "#/shared/lib/route.ts"
import { SettingsPlaceholder } from "#/domains/settings/SettingsPlaceholder.tsx"
import { settingsSectionLabel } from "#/layout/nav.ts"

export const Route = createFileRoute("/settings/projects/$projectId/$section")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "nav:settings.scopes.project") }],
  }),
  component: ProjectSectionRoute,
})

function ProjectSectionRoute() {
  const { projectId, section } = Route.useParams()
  const { t } = useTranslation("nav")
  return <SettingsPlaceholder title={settingsSectionLabel(t, "project", section, projectId)} />
}
