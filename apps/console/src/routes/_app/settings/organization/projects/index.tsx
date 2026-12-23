import { IconAdd } from "@sentry/icons/add"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { organizationQueries, useActiveOrganization } from "#/auth/organization.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import { SettingsPage } from "#/shared/ui/SettingsCard.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export const Route = createFileRoute("/_app/settings/organization/projects/")({
  head: pageHead("settings:projects.title"),
  component: ProjectListRoute,
})

function ProjectListRoute() {
  const { t } = useTranslation("settings")
  const projects = useProjects()
  const { organizationId } = useActiveOrganization()
  const teams = useQuery(organizationQueries.teams(organizationId))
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
