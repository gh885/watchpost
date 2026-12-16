import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { SlugSchema } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { useCreateProject } from "#/domains/projects/admin.ts"
import { PLATFORMS } from "#/domains/projects/platforms.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { decodeOrganizationId, decodeTeamId } from "#/shared/api/ids.ts"
import { pageTitle } from "#/shared/lib/route.ts"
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

export const Route = createFileRoute("/settings/organization/projects/new")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:projects.new.title") }],
  }),
  component: NewProjectRoute,
})

const decodeSlug = Schema.decodeUnknownOption(SlugSchema)

function NewProjectRoute() {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const navigate = useNavigate()
  const { userId, organizationId } = useActiveOrganization()
  const teams = useOrganizationTeams(Option.fromUndefinedOr(organizationId))
  const create = useCreateProject(userId, organizationId)
  const [slug, setSlug] = useState("")
  const [platform, setPlatform] = useState("javascript")
  const [teamIds, setTeamIds] = useState<readonly string[]>([])
  const selectedTeams = new Set(teamIds)
  const decoded = decodeSlug(slug.trim())
  const valid = Option.isSome(decoded) && teamIds.length > 0 && organizationId !== undefined

  return (
    <>
      <PageHeader title={t("projects.new.title")} />
      <SettingsPage width="narrow">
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
              onValueChange={(v) => {
                setPlatform(v ?? "javascript")
              }}
            >
              <SelectTrigger size="lg" className="w-full">
                <span className="flex items-center gap-2">
                  <ProjectIcon platform={platform} />
                  {PLATFORMS.find((c) => c.id === platform)?.label}
                </span>
              </SelectTrigger>
              <SelectContent>
                {PLATFORMS.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="flex items-center gap-2">
                      <ProjectIcon platform={c.id} />
                      {c.label}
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
                onChange={(e) => {
                  setSlug(e.target.value)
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
                          setTeamIds((prev) =>
                            checked ? [...prev, team.id] : prev.filter((id) => id !== team.id),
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
            onClick={() => void navigate({ to: "/settings/organization/projects" })}
          >
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={!valid || create.isPending}
            onClick={() => {
              if (Option.isNone(decoded) || organizationId === undefined) return
              create.mutate(
                {
                  organizationId: decodeOrganizationId(organizationId),
                  slug: decoded.value,
                  platform,
                  teamIds: teamIds.map((id) => decodeTeamId(id)),
                },
                {
                  onSuccess: (p) =>
                    void navigate({
                      to: "/settings/projects/$projectId",
                      params: { projectId: p.projectId },
                    }),
                  onError: () => void toast.add({ title: t("projects.new.failed") }),
                },
              )
            }}
          >
            {t("projects.new.submit")}
          </Button>
        </div>
      </SettingsPage>
    </>
  )
}
