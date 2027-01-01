import { IconChevron } from "@sentry/icons/chevron"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { organizationQueries, useActiveOrganization } from "#/auth/organization.ts"
import { useProjects, useUpdateProject } from "#/domains/projects/queries.ts"
import { decodeTeamId } from "#/shared/api/ids.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage } from "@/components/settings-card.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/teams")({
  loader: async ({ context }) => {
    if (context.organizationId !== undefined) {
      await context.queryClient.query(organizationQueries.teams(context.organizationId))
    }
  },
  head: pageHead("settings:project.teams.title"),
  component: ProjectTeamsRoute,
})

function ProjectTeamsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const { project } = useProjects(projectId)
  const { organizationId } = useActiveOrganization()
  const teams = useQuery(organizationQueries.teams(organizationId))
  const update = useUpdateProject(projectId)
  const teamNames = new Map((teams.data ?? []).map((team) => [team.id, team.name]))
  const nameOf = (id: string) => teamNames.get(id) ?? id

  if (project === undefined) return null

  const save = (next: readonly string[]) => {
    update.mutate(
      { teamIds: next.map((id) => decodeTeamId(id)) },
      mutationToast({
        success: t("project.teams.saved"),
        error: t("project.teams.failed"),
      }),
    )
  }

  const assigned = new Set<string>(project.teamIds)
  const available = (teams.data ?? []).filter((team) => !assigned.has(team.id))
  const disabled = !project.canAdmin || update.isPending

  return (
    <>
      <PageHeader title={t("project.teams.pageTitle", { project: project.slug })} />
      <SettingsPage>
        <p className="text-sm text-muted-foreground">{t("project.teams.intro")}</p>
        <section className="overflow-hidden rounded-md border bg-card">
          <header className="flex items-center justify-between gap-4 border-b px-4 py-2">
            <span className="text-sm">{t("project.teams.column")}</span>
            <DropdownMenu>
              <DropdownMenuTrigger
                data-slot="button"
                render={<Button variant="outline" size="sm" disabled={disabled} />}
              >
                {t("project.teams.add")}
                <IconChevron direction="down" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {available.length === 0 ? (
                  <DropdownMenuItem disabled>{t("project.teams.allAssigned")}</DropdownMenuItem>
                ) : (
                  available.map((team) => (
                    <DropdownMenuItem
                      key={team.id}
                      onClick={() => {
                        save([...project.teamIds, team.id])
                      }}
                    >
                      {team.name}
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          {project.teamIds.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted-foreground">{t("project.teams.empty")}</p>
          ) : (
            <ul>
              {project.teamIds.map((teamId) => (
                <li key={teamId} className="flex items-center justify-between gap-4 px-4 py-4">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex size-6 flex-none items-center justify-center rounded-md bg-accent text-xs font-medium text-accent-foreground uppercase">
                      {nameOf(teamId).slice(0, 1)}
                    </span>
                    <span className="truncate text-sm">{nameOf(teamId)}</span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    onClick={() => {
                      save(project.teamIds.filter((id) => id !== teamId))
                    }}
                  >
                    {t("project.teams.remove")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </SettingsPage>
    </>
  )
}
