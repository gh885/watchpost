import { IconChevron } from "@sentry/icons/chevron"
import { createFileRoute } from "@tanstack/react-router"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"

import { TeamIdSchema } from "@watchpost/contract"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toast,
} from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { useUpdateProject } from "#/domains/projects/admin.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"

export const Route = createFileRoute("/settings/projects/$projectId/teams")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:project.teams.title") }],
  }),
  component: ProjectTeamsRoute,
})

const decodeTeamIds = Schema.decodeUnknownSync(Schema.Array(TeamIdSchema))

function ProjectTeamsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const projects = useProjects(projectId, { autoSelect: false })
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)

  return (
    <>
      <PageHeader
        title={
          project === undefined
            ? t("project.teams.title")
            : t("project.teams.pageTitle", { project: project.slug })
        }
      />
      <SettingsPage>
        <p className="text-sm text-muted-foreground">{t("project.teams.intro")}</p>
        {project === undefined ? (
          <div className="p-4">
            <QueryState
              pending={projects.isPending}
              error={projects.isError ? projects.error : undefined}
              onRetry={() => {
                void projects.refetch()
              }}
            />
          </div>
        ) : (
          <TeamsPanel projectId={projectId} teamIds={project.teamIds} canAdmin={project.canAdmin} />
        )}
      </SettingsPage>
    </>
  )
}

function TeamsPanel({
  projectId,
  teamIds,
  canAdmin,
}: {
  readonly projectId: string
  readonly teamIds: readonly string[]
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const organization = useActiveOrganization()
  const teams = useOrganizationTeams(Option.fromUndefinedOr(organization.organizationId))
  const update = useUpdateProject(organization.userId, organization.organizationId, projectId)
  const assigned = new Set(teamIds)
  const available = (teams.data ?? []).filter((team) => !assigned.has(team.id))
  const nameOf = (teamId: string) =>
    (teams.data ?? []).find((team) => team.id === teamId)?.name ?? teamId

  function save(next: readonly string[]) {
    update.mutate(
      { teamIds: decodeTeamIds(next) },
      {
        onSuccess: () => {
          toast.add({ title: t("project.teams.saved") })
        },
        onError: () => {
          toast.add({ title: t("project.teams.failed") })
        },
      },
    )
  }

  return (
    <section className="overflow-hidden rounded-md border bg-card">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-2">
        <span className="text-sm">{t("project.teams.column")}</span>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-slot="button"
            render={<Button variant="outline" size="sm" disabled={!canAdmin || update.isPending} />}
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
                    save([...teamIds, team.id])
                  }}
                >
                  {team.name}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {teamIds.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">{t("project.teams.empty")}</p>
      ) : (
        <ul>
          {teamIds.map((teamId) => (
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
                disabled={!canAdmin || update.isPending}
                onClick={() => {
                  save(teamIds.filter((id) => id !== teamId))
                }}
              >
                {t("project.teams.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
