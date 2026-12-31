import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { ProjectSettingsPage } from "#/domains/projects/ProjectSettingsPage.tsx"
import { projectConfigQueries } from "#/domains/projects/queries.ts"
import { QuotaConfigCard } from "#/domains/projects/QuotaConfigCard.tsx"
import { ProjectUsageCard } from "#/domains/usage/ProjectUsageCard.tsx"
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
  return (
    <ProjectSettingsPage projectId={projectId} title={t("quotas.title")}>
      {(project) => (
        <>
          <QuotaConfigCard projectId={projectId} canAdmin={project.canAdmin} />
          <ProjectUsageCard projectId={projectId} />
        </>
      )}
    </ProjectSettingsPage>
  )
}
