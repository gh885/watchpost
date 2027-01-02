import { createFileRoute, notFound } from "@tanstack/react-router"

import { hasSettingsSection, settingsSectionLabel } from "#/layout/settings-nav.ts"
import { SettingsSectionPlaceholder } from "#/layout/SettingsSectionPlaceholder.tsx"
import { pageHeadTitle } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/projects/$projectId/$section")({
  beforeLoad: ({ params }) => {
    if (!hasSettingsSection("project", params.section)) throw notFound()
  },
  head: ({ match, params }) =>
    pageHeadTitle(
      match.context.i18n,
      settingsSectionLabel(match.context.i18n.t, "project", params.section, params.projectId),
    ),
  component: ProjectSectionRoute,
})

function ProjectSectionRoute() {
  const { projectId, section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="project" section={section} projectId={projectId} />
}
