import { IconAdd } from "@sentry/icons/add"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ensureOrganizationTeams } from "#/app/context.ts"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

export const Route = createFileRoute("/settings/organization/projects/")({
  loader: ({ context }) => ensureOrganizationTeams(context.queryClient),
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:projects.title") }],
  }),
  component: ProjectListRoute,
})

function ProjectListRoute() {
  const { t } = useTranslation("settings")
  const projects = useProjects()
  const { organizationId } = useActiveOrganization()
  const teams = useOrganizationTeams(organizationId)
  const [search, setSearch] = useState("")
  const term = search.trim().toLowerCase()
  const visible = projects.projects.filter((p) => term === "" || p.slug.includes(term))
  const teamNames = new Map((teams.data ?? []).map((team) => [team.id, team.name]))

  return (
    <>
      <PageHeader title={t("projects.title")} />
      <SettingsPage>
        <div className="flex flex-none items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t("projects.search")}
              className="h-9"
            />
          </div>
          {projects.projects.some((p) => p.canAdmin) && (
            <Button render={<Link to="/settings/organization/projects/new" />}>
              <IconAdd aria-hidden="true" />
              {t("projects.create")}
            </Button>
          )}
        </div>
        <section className="overflow-hidden rounded-md border bg-card">
          <header className="border-b px-4 py-4 text-xs leading-none font-medium text-muted-foreground uppercase">
            {t("projects.title")}
          </header>
          {visible.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("projects.empty")}</EmptyTitle>
                <EmptyDescription>{t("projects.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="divide-y">
              {visible.map((project) => {
                const names = project.teamIds
                  .map((id) => teamNames.get(id))
                  .filter((n) => n !== undefined)
                return (
                  <li
                    key={project.projectId}
                    className="flex items-center justify-between gap-4 px-4 py-4"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <ProjectIcon platform={Option.getOrUndefined(project.platform)} size="lg" />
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
      </SettingsPage>
    </>
  )
}
