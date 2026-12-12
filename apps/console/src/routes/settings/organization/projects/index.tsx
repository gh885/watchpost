import { IconAdd } from "@sentry/icons/add"
import { IconSearch } from "@sentry/icons/search"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, InputGroup, InputGroupAddon, InputGroupInput } from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"

export const Route = createFileRoute("/settings/organization/projects/")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:projects.title") }],
  }),
  component: ProjectListRoute,
})

function ProjectListRoute() {
  const { t } = useTranslation("settings")
  const projects = useProjects(undefined, { autoSelect: false })
  const organization = useActiveOrganization()
  const teams = useOrganizationTeams(Option.fromUndefinedOr(organization.organizationId))
  const [search, setSearch] = useState("")
  const term = search.trim().toLowerCase()
  const visible = projects.projects.filter((project) => term === "" || project.slug.includes(term))
  const canCreate = projects.projects.some((project) => project.canAdmin)
  const teamName = (teamId: string) => (teams.data ?? []).find((team) => team.id === teamId)?.name

  return (
    <>
      <PageHeader title={t("projects.title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="flex w-full flex-col gap-4">
          <div className="flex flex-none items-center gap-2">
            <div className="min-w-0 flex-1">
              <InputGroup className="h-9">
                <InputGroupAddon>
                  <IconSearch aria-hidden="true" className="size-4" />
                </InputGroupAddon>
                <InputGroupInput
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                  }}
                  placeholder={t("projects.search")}
                  aria-label={t("projects.search")}
                />
              </InputGroup>
            </div>
            {canCreate ? (
              <Button render={<Link to="/settings/organization/projects/new" />}>
                <IconAdd aria-hidden="true" />
                {t("projects.create")}
              </Button>
            ) : null}
          </div>
          <section className="overflow-hidden rounded-md border bg-card">
            <header className="border-b px-4 py-4 text-xs leading-none font-medium text-muted-foreground uppercase">
              {t("projects.title")}
            </header>
            {projects.isPending || projects.isError ? (
              <div className="p-4">
                <QueryState
                  pending={projects.isPending}
                  error={projects.isError ? projects.error : undefined}
                  onRetry={() => {
                    void projects.refetch()
                  }}
                />
              </div>
            ) : visible.length === 0 ? (
              <div className="p-4">
                <QueryState
                  emptyTitle={t("projects.empty")}
                  emptyDescription={t("projects.emptyDescription")}
                />
              </div>
            ) : (
              <ul className="divide-y">
                {visible.map((project) => {
                  const names = project.teamIds
                    .map((teamId) => teamName(teamId))
                    .filter((name) => name !== undefined)
                  return (
                    <li
                      key={project.projectId}
                      className="flex items-center justify-between gap-4 px-4 py-4"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ProjectIcon
                          platform={
                            project.platform._tag === "Some" ? project.platform.value : undefined
                          }
                          size="lg"
                        />
                        <Link
                          to="/settings/projects/$projectId"
                          params={{ projectId: project.projectId }}
                          search={{ projectId: project.projectId }}
                          className="truncate text-sm text-link hover:underline"
                        >
                          {project.slug}
                        </Link>
                      </div>
                      <div className="flex flex-none items-center gap-1.5">
                        {names.length === 0 ? (
                          <span className="block w-40 border-t border-dashed border-border" />
                        ) : (
                          names.map((name) => (
                            <span
                              key={name}
                              className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
                            >
                              {name}
                            </span>
                          ))
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
