import { createFileRoute } from "@tanstack/react-router"

import { SettingsSectionPlaceholder } from "#/layout/SettingsSectionPlaceholder.tsx"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/projects/$projectId/$section")({
  head: pageHead("nav:settings.scopes.project"),
  component: ProjectSectionRoute,
})

function ProjectSectionRoute() {
  const { projectId, section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="project" section={section} projectId={projectId} />
}
