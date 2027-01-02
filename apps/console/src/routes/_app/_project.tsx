import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { resolveProject, useProjects } from "#/domains/projects/queries.ts"
import { EmptyState } from "@/components/empty-state.tsx"

export const Route = createFileRoute("/_app/_project")({
  beforeLoad: ({ context, search }) => {
    const defaultProject = context.projects[0]
    if (search.projectId === undefined && defaultProject !== undefined) {
      throw redirect({
        to: ".",
        search: (prev) => ({ ...prev, projectId: defaultProject.projectId }),
        replace: true,
      })
    }
    return { project: resolveProject(context.projects, search.projectId) }
  },
  component: ProjectLayoutRoute,
})

function ProjectLayoutRoute() {
  const { projectId } = Route.useSearch()
  const { t } = useTranslation("common")
  const projects = useProjects(projectId)

  if (projects.project === undefined) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <EmptyState title={t("projects.empty")} description={t("projects.emptyDescription")} />
      </div>
    )
  }

  return <Outlet />
}
