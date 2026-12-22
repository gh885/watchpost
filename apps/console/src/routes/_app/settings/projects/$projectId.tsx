import { createFileRoute, notFound, Outlet } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { RouteNotFound } from "#/layout/RouteFeedback.tsx"
import { parseProjectId } from "#/shared/api/ids.ts"

export const Route = createFileRoute("/_app/settings/projects/$projectId")({
  params: {
    parse: ({ projectId }) => {
      const parsed = parseProjectId(projectId)
      return parsed === false ? false : { projectId: parsed }
    },
  },
  staticData: { settingsScope: "project" },
  beforeLoad: ({ context, params }) => {
    const project = context.projects.find((item) => item.projectId === params.projectId)
    if (project === undefined) throw notFound()
  },
  notFoundComponent: ProjectNotFound,
  component: Outlet,
})

function ProjectNotFound() {
  const { t } = useTranslation("settings")
  return <RouteNotFound backTo="/settings/organization/projects" backLabel={t("projects.title")} />
}
