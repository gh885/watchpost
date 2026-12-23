import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { projectConfigQueries, useProjects } from "#/domains/projects/queries.ts"
import { QuotaConfigCard } from "#/domains/projects/QuotaConfigCard.tsx"
import { ProjectUsageCard } from "#/domains/usage/ProjectUsageCard.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SettingsPage } from "#/shared/ui/SettingsCard.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/quotas")({
  loader: ({ context, params }) =>
    context.queryClient.query(projectConfigQueries.detail(params.projectId)),
  head: pageHead("settings:quotas.title"),
  component: ProjectQuotasRoute,
})

function ProjectQuotasRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <>
      <PageHeader title={t("quotas.title")} />
      <SettingsPage>
        <QuotaConfigCard projectId={projectId} canAdmin={project.canAdmin} />
        <ProjectUsageCard projectId={projectId} />
      </SettingsPage>
    </>
  )
}
