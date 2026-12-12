import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"
import { TeamIdSchema } from "@watchpost/contract"

import { Button, Checkbox, Label, Skeleton, toast } from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { useUpdateProject } from "#/domains/projects/admin.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage } from "#/domains/settings/SettingsCard.tsx"

export const Route = createFileRoute("/settings/projects/$projectId/teams")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:project.teams.title") }],
  }),
  component: ProjectTeamsRoute,
})

const decodeTeamId = Schema.decodeUnknownSync(TeamIdSchema)

function ProjectTeamsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const projects = useProjects(projectId, { autoSelect: false })
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)

  return (
    <>
      <PageHeader title={t("project.teams.title")} />
      <SettingsPage width="narrow">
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
          <TeamsCard
            key={project.teamIds.join(",")}
            projectId={projectId}
            teamIds={project.teamIds}
            canAdmin={project.canAdmin}
          />
        )}
      </SettingsPage>
    </>
  )
}

function TeamsCard({
  projectId,
  teamIds,
  canAdmin,
}: {
  readonly projectId: string
  readonly teamIds: readonly string[]
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const organization = useActiveOrganization()
  const teams = useOrganizationTeams(Option.fromUndefinedOr(organization.organizationId))
  const update = useUpdateProject(organization.userId, organization.organizationId, projectId)
  const [editedTeams, setEditedTeams] = useState<readonly string[] | undefined>(undefined)
  const selected = editedTeams ?? teamIds
  const chosen = new Set(selected)
  const assigned = new Set<string>(teamIds)
  const changed = selected.length !== teamIds.length || selected.some((id) => !assigned.has(id))

  return (
    <SettingsCard title={t("project.teams.title")} description={t("project.teams.description")}>
      <div className="flex flex-col gap-3 px-4 py-3">
        {teams.isPending ? (
          <Skeleton className="h-6 w-40" />
        ) : (
          (teams.data ?? []).map((team) => (
            <div key={team.id} className="flex items-center gap-2">
              <Checkbox
                id={`team-${team.id}`}
                checked={chosen.has(team.id)}
                disabled={!canAdmin || update.isPending}
                onCheckedChange={(checked) => {
                  const previous = editedTeams ?? teamIds
                  setEditedTeams(
                    checked ? [...previous, team.id] : previous.filter((id) => id !== team.id),
                  )
                }}
              />
              <Label htmlFor={`team-${team.id}`}>{team.name}</Label>
            </div>
          ))
        )}
        <div>
          <Button
            size="sm"
            disabled={!canAdmin || update.isPending || selected.length === 0 || !changed}
            onClick={() => {
              update.mutate(
                { teamIds: selected.map((teamId) => decodeTeamId(teamId)) },
                {
                  onSuccess: () => {
                    setEditedTeams(undefined)
                    toast.add({ title: t("project.teams.saved") })
                  },
                  onError: () => {
                    toast.add({ title: t("project.teams.failed") })
                  },
                },
              )
            }}
          >
            {tc("actions.save")}
          </Button>
        </div>
      </div>
    </SettingsCard>
  )
}
