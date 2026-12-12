import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"
import { OrganizationIdSchema, SlugSchema, TeamIdSchema } from "@watchpost/contract"

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  Label,
  Skeleton,
  toast,
} from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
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
  const [platform, setPlatform] = useState("")
  const [teamIds, setTeamIds] = useState<readonly string[]>([])
  const selectedTeams = new Set(teamIds)
  const decoded = decodeSlug(slug.trim())
  const valid =
    Option.isSome(decoded) && teamIds.length > 0 && organization.organizationId !== undefined

  return (
    <>
      <PageHeader title={t("projects.new.title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <Card className="mx-auto w-full max-w-2xl">
          <CardHeader>
            <CardTitle>{t("projects.new.title")}</CardTitle>
            <CardDescription>{t("projects.new.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="project-slug">{t("projects.new.slug.label")}</FieldLabel>
                <Input
                  id="project-slug"
                  value={slug}
                  placeholder={t("projects.new.slug.placeholder")}
                  onChange={(event) => {
                    setSlug(event.target.value)
                  }}
                />
                <FieldDescription>
                  {slug.trim() !== "" && Option.isNone(decoded)
                    ? t("projects.new.slug.invalid")
                    : t("projects.new.slug.description")}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="project-platform">
                  {t("projects.new.platform.label")}
                </FieldLabel>
                <Input
                  id="project-platform"
                  value={platform}
                  placeholder={t("projects.new.platform.placeholder")}
                  onChange={(event) => {
                    setPlatform(event.target.value)
                  }}
                />
                <FieldDescription>{t("projects.new.platform.description")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>{t("projects.new.teams.label")}</FieldLabel>
                {teams.isPending ? (
                  <Skeleton className="h-8 w-full" />
                ) : (teams.data ?? []).length === 0 ? (
                  <FieldDescription>{t("projects.new.teams.empty")}</FieldDescription>
                ) : (
                  <div className="flex flex-col gap-2">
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
                <FieldDescription>{t("projects.new.teams.description")}</FieldDescription>
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end">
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
                const trimmedPlatform = platform.trim()
                create.mutate(
                  {
                    organizationId: decodeOrganizationId(organization.organizationId),
                    slug: decoded.value,
                    ...(trimmedPlatform === "" ? {} : { platform: trimmedPlatform }),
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
          </CardFooter>
        </Card>
      </div>
    </>
  )
}
