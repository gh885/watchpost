import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { MAX_SLUG_LENGTH } from "@watchpost/contract"
import { Schema } from "effect"
import { useTranslation } from "react-i18next"

import { organizationQueries, useActiveOrganization } from "#/auth/organization.ts"
import { PLATFORMS } from "#/domains/projects/platforms.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useCreateProject } from "#/domains/projects/queries.ts"
import { projectSlugSchema } from "#/domains/projects/validation.ts"
import { decodeOrganizationId, decodeTeamId } from "#/shared/api/ids.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { localizedStandardSchema } from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage } from "@/components/settings-card.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { Label } from "@/components/ui/label.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { UnsavedChangesBlocker } from "@/components/unsaved-changes-blocker.tsx"

export const Route = createFileRoute("/_app/settings/organization/projects/new")({
  head: pageHead("settings:projects.new.title"),
  component: NewProjectRoute,
})

const INITIAL_TEAMS: string[] = []

const teamIdsSchema = Schema.mutable(Schema.Array(Schema.String)).check(
  Schema.makeFilter((ids: readonly string[]) => (ids.length > 0 ? true : "teamsRequired")),
)

function NewProjectRoute() {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const navigate = Route.useNavigate()
  const { organizationId } = useActiveOrganization()
  const teams = useQuery(organizationQueries.teams(organizationId))
  const create = useCreateProject()

  const platformOptions: readonly SelectFieldOption[] = PLATFORMS.map((item) => ({
    value: item.id,
    label: (
      <span className="flex items-center gap-2">
        <ProjectIcon platform={item.id} />
        {item.label}
      </span>
    ),
  }))

  const form = useAppForm({
    defaultValues: {
      platform: "javascript",
      slug: "",
      teamIds: INITIAL_TEAMS,
    },
    onSubmit: async ({ value }) => {
      if (organizationId === undefined) return
      await create.mutateAsync(
        {
          organizationId: decodeOrganizationId(organizationId),
          slug: value.slug.trim(),
          platform: value.platform,
          teamIds: value.teamIds.map((id) => decodeTeamId(id)),
        },
        mutationToast({
          error: t("projects.new.failed"),
          onSuccess: (project) =>
            void navigate({
              to: "/settings/projects/$projectId",
              params: { projectId: project.projectId },
            }),
        }),
      )
    },
  })

  return (
    <>
      <PageHeader title={t("projects.new.title")} />
      <SettingsPage width="narrow">
        <AppForm form={form} className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-xl font-semibold">{t("projects.new.title")}</CardTitle>
              <CardDescription className="text-sm">{t("projects.new.description")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6 pt-2">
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
                    onDynamic: localizedStandardSchema(projectSlugSchema, () =>
                      t("projects.new.slug.invalid", { max: MAX_SLUG_LENGTH }),
                    ),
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
                    onDynamic: localizedStandardSchema(teamIdsSchema, () =>
                      t("projects.new.teams.required"),
                    ),
                  }}
                >
                  {(field) => {
                    const selectedTeams = new Set(field.state.value)
                    return (
                      <field.FieldControl
                        label={t("projects.new.teams.label")}
                        description={t("projects.new.teams.description")}
                      >
                        {({ invalid, describedBy }) => {
                          const availableTeams = teams.data
                          if (availableTeams === undefined) {
                            return (
                              <QueryFallback
                                query={teams}
                                pendingFallback={<Skeleton className="h-9 w-full" />}
                              />
                            )
                          }
                          if (availableTeams.length === 0) {
                            return (
                              <span className="text-xs text-muted-foreground">
                                {t("projects.new.teams.empty")}
                              </span>
                            )
                          }
                          return (
                            <div className="rounded-lg border">
                              <ScrollArea className="max-h-32">
                                <div className="flex flex-col gap-2 px-3 py-2">
                                  {availableTeams.map((team) => (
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
                              </ScrollArea>
                            </div>
                          )
                        }}
                      </field.FieldControl>
                    )
                  }}
                </form.AppField>
              </div>
              {teams.isRefetchError && <RefetchErrorBanner onRetry={teams.refetch} />}
            </CardContent>
          </Card>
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
