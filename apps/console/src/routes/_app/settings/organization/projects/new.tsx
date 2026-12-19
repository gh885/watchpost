import { createFileRoute } from "@tanstack/react-router"
import { SlugSchema } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization, useOrganizationTeams } from "#/domains/organizations/queries.ts"
import { PLATFORMS } from "#/domains/projects/platforms.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useCreateProject } from "#/domains/projects/queries.ts"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { UnsavedChangesBlocker } from "#/layout/RouteFeedback.tsx"
import { decodeOrganizationId, decodeTeamId } from "#/shared/api/ids.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import {
  AppForm,
  Button,
  Checkbox,
  Label,
  Skeleton,
  useAppForm,
  type SelectFieldOption,
} from "@/index.ts"

export const Route = createFileRoute("/_app/settings/organization/projects/new")({
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(match.context.i18n, match.context.i18n.t("settings:projects.new.title")) },
    ],
  }),
  component: NewProjectRoute,
})

const decodeSlug = Schema.decodeUnknownOption(SlugSchema)

const INITIAL_TEAMS: string[] = []

function NewProjectRoute() {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const navigate = Route.useNavigate()
  const { organizationId } = useActiveOrganization()
  const teams = useOrganizationTeams(organizationId)
  const create = useCreateProject()

  const platformOptions = useMemo<readonly SelectFieldOption[]>(
    () =>
      PLATFORMS.map((item) => ({
        value: item.id,
        label: (
          <span className="flex items-center gap-2">
            <ProjectIcon platform={item.id} />
            {item.label}
          </span>
        ),
      })),
    [],
  )

  const form = useAppForm({
    defaultValues: {
      platform: "javascript",
      slug: "",
      teamIds: INITIAL_TEAMS,
    },
    onSubmit: async ({ value }) => {
      const decoded = decodeSlug(value.slug.trim())
      if (Option.isNone(decoded) || organizationId === undefined) return
      try {
        await create.mutateAsync(
          {
            organizationId: decodeOrganizationId(organizationId),
            slug: decoded.value,
            platform: value.platform,
            teamIds: value.teamIds.map((id) => decodeTeamId(id)),
          },
          mutationToast({
            error: t("projects.new.failed"),
            onSuccess: (p) =>
              void navigate({
                to: "/settings/projects/$projectId",
                params: { projectId: p.projectId },
              }),
          }),
        )
      } catch {
        return
      }
    },
  })

  return (
    <>
      <PageHeader title={t("projects.new.title")} />
      <SettingsPage width="narrow">
        <AppForm form={form} className="flex flex-col gap-4">
          <section className="flex flex-col gap-8 rounded-md border bg-card p-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-xl font-semibold">{t("projects.new.title")}</h1>
              <p className="text-sm text-muted-foreground">{t("projects.new.description")}</p>
            </div>
            <form.AppField name="platform">
              {(field) => (
                <field.SelectField
                  label={t("projects.new.platform.label")}
                  description={t("projects.new.platform.description")}
                  size="lg"
                  options={platformOptions}
                />
              )}
            </form.AppField>
            <div className="grid gap-6 sm:grid-cols-2">
              <form.AppField
                name="slug"
                validators={{
                  onDynamic: ({ value }) =>
                    Option.isSome(decodeSlug(value.trim()))
                      ? undefined
                      : t("projects.new.slug.invalid"),
                }}
              >
                {(field) => (
                  <field.TextField
                    label={t("projects.new.slug.label")}
                    description={t("projects.new.slug.description")}
                    placeholder={t("projects.new.slug.placeholder")}
                    size="lg"
                    spellCheck={false}
                    autoCapitalize="none"
                    required
                  />
                )}
              </form.AppField>
              <form.AppField
                name="teamIds"
                validators={{
                  onDynamic: ({ value }) =>
                    value.length > 0 ? undefined : t("projects.new.teams.required"),
                }}
              >
                {(field) => {
                  const selectedTeams = new Set(field.state.value)
                  return (
                    <field.FieldControl
                      label={t("projects.new.teams.label")}
                      description={t("projects.new.teams.description")}
                    >
                      {({ invalid, describedBy }) =>
                        teams.isPending ? (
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
                                  aria-invalid={invalid}
                                  aria-describedby={describedBy}
                                  onBlur={field.handleBlur}
                                  onCheckedChange={(checked) => {
                                    const next = checked
                                      ? [...field.state.value, team.id]
                                      : field.state.value.filter((id) => id !== team.id)
                                    field.handleChange(next)
                                  }}
                                />
                                <Label htmlFor={`team-${team.id}`}>{team.name}</Label>
                              </div>
                            ))}
                          </div>
                        )
                      }
                    </field.FieldControl>
                  )
                }}
              </form.AppField>
            </div>
          </section>
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void navigate({ to: "/settings/organization/projects" })}
            >
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton disabled={organizationId === undefined}>
              {t("projects.new.submit")}
            </form.SubmitButton>
          </div>
          <form.Subscribe
            selector={(state) => state.isDirty && !state.isSubmitting && !state.isSubmitSuccessful}
          >
            {(dirty) => <UnsavedChangesBlocker when={dirty} />}
          </form.Subscribe>
        </AppForm>
      </SettingsPage>
    </>
  )
}
