import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { BuiltinFiltersCard, CustomFiltersCard } from "#/domains/projects/InboundFiltersCard.tsx"
import { ProjectSettingsPage } from "#/domains/projects/ProjectSettingsPage.tsx"
import { projectConfigQueries } from "#/domains/projects/queries.ts"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/projects/$projectId/filters")({
  loader: ({ context, params }) =>
    context.queryClient.query(projectConfigQueries.detail(params.projectId)),
  head: pageHead("settings:filters.title"),
  component: ProjectFiltersRoute,
})

function ProjectFiltersRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  return (
    <ProjectSettingsPage projectId={projectId} title={t("filters.title")}>
      {(project) => (
        <>
          <BuiltinFiltersCard projectId={projectId} canAdmin={project.canAdmin} />
          <CustomFiltersCard projectId={projectId} canAdmin={project.canAdmin} />
        </>
      )}
    </ProjectSettingsPage>
  )
}
