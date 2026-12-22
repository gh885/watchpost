import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { projectConfigQueries, useProjects } from "#/domains/projects/queries.ts"
import { QuotaConfigCard } from "#/domains/projects/QuotaConfigCard.tsx"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { ProjectUsageCard } from "#/domains/usage/ProjectUsageCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageHead } from "#/shared/router/route.ts"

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
