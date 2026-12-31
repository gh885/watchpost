import { createFileRoute } from "@tanstack/react-router"

import { pageHead } from "#/shared/router/route.ts"
import { SettingsSectionPlaceholder } from "#/shared/ui/SettingsPlaceholder.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/$section")({
  head: pageHead("nav:settings.scopes.project"),
  component: ProjectSectionRoute,
})

function ProjectSectionRoute() {
  const { projectId, section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="project" section={section} projectId={projectId} />
}
