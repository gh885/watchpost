import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Badge,
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsToolbar } from "#/domains/settings/SettingsCard.tsx"

export const Route = createFileRoute("/settings/organization/projects/")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:projects.title") }],
  }),
  component: ProjectListRoute,
})

function ProjectListRoute() {
  const { t } = useTranslation("settings")
  const projects = useProjects(undefined, { autoSelect: false })
  const [search, setSearch] = useState("")
  const term = search.trim().toLowerCase()
  const visible = projects.projects.filter((project) => term === "" || project.slug.includes(term))
  const canCreate = projects.projects.some((project) => project.canAdmin)

  return (
    <>
      <PageHeader title={t("projects.title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <SettingsToolbar
            actions={
              canCreate ? (
                <Button size="sm" render={<Link to="/settings/organization/projects/new" />}>
                  {t("projects.create")}
                </Button>
              ) : undefined
            }
          >
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
              }}
              placeholder={t("projects.search")}
              aria-label={t("projects.search")}
              className="max-w-sm"
            />
          </SettingsToolbar>
          {projects.isPending || projects.isError ? (
            <QueryState
              pending={projects.isPending}
              error={projects.isError ? projects.error : undefined}
              onRetry={() => {
                void projects.refetch()
              }}
            />
          ) : visible.length === 0 ? (
            <QueryState
              emptyTitle={t("projects.empty")}
              emptyDescription={t("projects.emptyDescription")}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("projects.columns.name")}</TableHead>
                    <TableHead>{t("projects.columns.platform")}</TableHead>
                    <TableHead>{t("projects.columns.teams")}</TableHead>
                    <TableHead className="text-right">{t("projects.columns.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((project) => (
                    <TableRow key={project.projectId}>
                      <TableCell>
                        <Link
                          to="/settings/projects/$projectId"
                          params={{ projectId: project.projectId }}
                          search={{ projectId: project.projectId }}
                          className="font-medium hover:underline"
                        >
                          {project.slug}
                        </Link>
                        <span className="block font-mono text-xs text-muted-foreground">
                          {project.projectId}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {project.platform._tag === "Some" ? project.platform.value : t("none")}
                        </Badge>
                      </TableCell>
                      <TableCell>{project.teamIds.length}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!project.canAdmin}
                          render={
                            <Link
                              to="/settings/projects/$projectId"
                              params={{ projectId: project.projectId }}
                              search={{ projectId: project.projectId }}
                            />
                          }
                        >
                          {t("projects.settings")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
