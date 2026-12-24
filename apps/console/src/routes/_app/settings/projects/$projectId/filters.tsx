import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { BuiltinFiltersCard, CustomFiltersCard } from "#/domains/projects/InboundFiltersCard.tsx"
import { projectConfigQueries, useProjects } from "#/domains/projects/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SettingsPage } from "#/shared/ui/SettingsCard.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/filters")({
  loader: ({ context, params }) =>
    context.queryClient.query(projectConfigQueries.detail(params.projectId)),
  head: pageHead("settings:filters.title"),
  component: ProjectFiltersRoute,
})

function ProjectFiltersRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <>
      <PageHeader title={t("filters.title")} />
      <SettingsPage>
        <BuiltinFiltersCard projectId={projectId} canAdmin={project.canAdmin} />
        <CustomFiltersCard projectId={projectId} canAdmin={project.canAdmin} />
      </SettingsPage>
    </>
  )
}
