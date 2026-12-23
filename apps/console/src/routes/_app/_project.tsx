import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { resolveProject, useProjects } from "#/domains/projects/queries.ts"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export const Route = createFileRoute("/_app/_project")({
  beforeLoad: ({ context, search, location }) => {
    const defaultProject = context.projects[0]
    if (search.projectId === undefined && defaultProject !== undefined) {
      const params = new URLSearchParams(location.searchStr)
      params.set("projectId", defaultProject.projectId)
      throw redirect({
        href: `${location.pathname}?${params.toString()}${location.hash}`,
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
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("projects.empty")}</EmptyTitle>
            <EmptyDescription>{t("projects.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  return <Outlet />
}
