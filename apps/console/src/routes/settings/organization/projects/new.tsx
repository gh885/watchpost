import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"
import { OrganizationIdSchema, SlugSchema, TeamIdSchema } from "@watchpost/contract"

import {
  Button,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Skeleton,
  toast,
} from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { PLATFORMS } from "#/domains/projects/platforms.ts"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { useCreateProject } from "#/domains/projects/admin.ts"

export const Route = createFileRoute("/settings/organization/projects/new")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:projects.new.title") }],
  }),
  component: NewProjectRoute,
})

const decodeSlug = Schema.decodeUnknownOption(SlugSchema)
const decodeOrganizationId = Schema.decodeUnknownSync(OrganizationIdSchema)
const decodeTeamId = Schema.decodeUnknownSync(TeamIdSchema)

function NewProjectRoute() {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const navigate = useNavigate()
  const organization = useActiveOrganization()
  const teams = useOrganizationTeams(Option.fromUndefinedOr(organization.organizationId))
  const create = useCreateProject(organization.userId, organization.organizationId)
  const [slug, setSlug] = useState("")
  const [platform, setPlatform] = useState("javascript")
  const [teamIds, setTeamIds] = useState<readonly string[]>([])
  const selectedTeams = new Set(teamIds)
  const decoded = decodeSlug(slug.trim())
  const valid =
    Option.isSome(decoded) && teamIds.length > 0 && organization.organizationId !== undefined

  return (
    <>
      <PageHeader title={t("projects.new.title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <section className="flex flex-col gap-8 rounded-md border bg-card p-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-xl font-semibold">{t("projects.new.title")}</h1>
              <p className="text-sm text-muted-foreground">{t("projects.new.description")}</p>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("projects.new.platform.label")}</span>
              <span className="text-xs text-muted-foreground">
                {t("projects.new.platform.description")}
              </span>
              <Select
                value={platform}
                onValueChange={(value) => {
                  setPlatform(value ?? "javascript")
                }}
              >
                <SelectTrigger size="lg" className="w-full">
                  <span className="flex items-center gap-2">
                    <ProjectIcon platform={platform} />
                    {PLATFORMS.find((candidate) => candidate.id === platform)?.label}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {PLATFORMS.map((candidate) => (
                    <SelectItem key={candidate.id} value={candidate.id}>
                      <span className="flex items-center gap-2">
                        <ProjectIcon platform={candidate.id} />
                        {candidate.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="project-slug">{t("projects.new.slug.label")}</Label>
                <Input
                  id="project-slug"
                  size="lg"
                  value={slug}
                  placeholder={t("projects.new.slug.placeholder")}
                  onChange={(event) => {
                    setSlug(event.target.value)
                  }}
                />
                <span className="text-xs text-muted-foreground">
                  {slug.trim() !== "" && Option.isNone(decoded)
                    ? t("projects.new.slug.invalid")
                    : t("projects.new.slug.description")}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <Label>{t("projects.new.teams.label")}</Label>
                {teams.isPending ? (
                  <Skeleton className="h-9 w-full" />
                ) : (teams.data ?? []).length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    {t("projects.new.teams.empty")}
                  </span>
                ) : (
                  <div className="flex max-h-32 flex-col gap-2 overflow-y-auto rounded-lg border px-3 py-2">
                    {(teams.data ?? []).map((team) => (
                      <div key={team.id} className="flex items-center gap-2">
                        <Checkbox
                          id={`team-${team.id}`}
                          checked={selectedTeams.has(team.id)}
                          onCheckedChange={(checked) => {
                            setTeamIds((previous) =>
                              checked
                                ? [...previous, team.id]
                                : previous.filter((id) => id !== team.id),
                            )
                          }}
                        />
                        <Label htmlFor={`team-${team.id}`}>{team.name}</Label>
                      </div>
                    ))}
                  </div>
                )}
                <span className="text-xs text-muted-foreground">
                  {t("projects.new.teams.description")}
                </span>
              </div>
            </div>
          </section>

          <div className="flex items-center justify-between gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void navigate({ to: "/settings/organization/projects" })
              }}
            >
              {tc("actions.cancel")}
            </Button>
            <Button
              disabled={!valid || create.isPending}
              onClick={() => {
                if (Option.isNone(decoded) || organization.organizationId === undefined) return
                create.mutate(
                  {
                    organizationId: decodeOrganizationId(organization.organizationId),
                    slug: decoded.value,
                    platform,
                    teamIds: teamIds.map((teamId) => decodeTeamId(teamId)),
                  },
                  {
                    onSuccess: (project) => {
                      void navigate({
                        to: "/settings/projects/$projectId",
                        params: { projectId: project.projectId },
                      })
                    },
                    onError: () => {
                      toast.add({ title: t("projects.new.failed") })
                    },
                  },
                )
              }}
            >
              {t("projects.new.submit")}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
