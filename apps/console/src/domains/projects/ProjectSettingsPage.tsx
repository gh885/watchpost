import type { ProjectListItem, ProjectId } from "@watchpost/contract"
import type { ReactNode } from "react"

import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage } from "@/components/settings-card.tsx"

export function ProjectSettingsPage({
  projectId,
  title,
  children,
}: {
  readonly projectId: ProjectId
  readonly title: string
  readonly children: (project: ProjectListItem) => ReactNode
}) {
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <>
      <PageHeader title={title} />
      <SettingsPage>{children(project)}</SettingsPage>
    </>
  )
}
