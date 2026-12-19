import { createFileRoute } from "@tanstack/react-router"
import { SlugSchema, type ProjectListItem, type UpdateProjectArgs } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useDeleteProject, useProjects, useUpdateProject } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage, SettingsRow } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { UnsavedChangesBlocker } from "#/layout/RouteFeedback.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { AppForm, Button, Input, useAppForm } from "@/index.ts"

const decodeSlug = Schema.decodeUnknownOption(SlugSchema)

export const Route = createFileRoute("/_app/settings/projects/$projectId/")({
  head: ({ match }) => ({
    meta: [
      {
        title: pageTitle(
          match.context.i18n,
          match.context.i18n.t("settings:project.general.title"),
        ),
      },
    ],
  }),
  component: ProjectSettingsRoute,
})

function ProjectSettingsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const { project } = useProjects(projectId)
  if (project === undefined) return null

  return (
    <>
      <PageHeader title={t("project.general.title")} />
      <Settings key={`${project.slug}:${project.teamIds.join(",")}`} project={project} />
    </>
  )
}

function EditableSettingsRow(p: {
  readonly label: string
  readonly description: string
  readonly initialValue: string
  readonly placeholder?: string
  readonly trim?: boolean
  readonly disabled: boolean
  readonly validate?: (value: string) => string | undefined
  readonly onDirtyChange: (dirty: boolean) => void
  readonly onSave: (value: string) => Promise<void>
}) {
  const { t: tc } = useTranslation("common")
  const normalize = (value: string) => (p.trim === true ? value.trim() : value)
  const form = useAppForm({
    defaultValues: { value: p.initialValue },
    onSubmit: async ({ value }) => {
      const normalized = normalize(value.value)
      if (normalized === p.initialValue) return
      await p.onSave(normalized)
      form.reset({ value: normalized })
      p.onDirtyChange(false)
    },
  })

  return (
    <SettingsRow label={p.label} description={p.description}>
      <AppForm form={form} className="flex w-full items-start gap-2">
        <form.AppField
          name="value"
          listeners={{
            onChange: ({ value }) => {
              p.onDirtyChange(normalize(value) !== p.initialValue)
            },
          }}
          {...(p.validate === undefined
            ? {}
            : {
                validators: {
                  onDynamic: ({ value }) => p.validate?.(normalize(value)),
                },
              })}
        >
          {(field) => (
            <field.TextField
              fieldClassName="min-w-0 flex-1"
              disabled={p.disabled}
              placeholder={p.placeholder}
              size="lg"
              aria-label={p.label}
            />
          )}
        </form.AppField>
        <form.Subscribe selector={(state) => normalize(state.values.value) === p.initialValue}>
          {(unchanged) => (
            <form.SubmitButton disabled={p.disabled || unchanged}>
              {tc("actions.save")}
            </form.SubmitButton>
          )}
        </form.Subscribe>
      </AppForm>
    </SettingsRow>
  )
}

function Settings({ project }: { readonly project: ProjectListItem }) {
  const { t } = useTranslation("settings")
  const navigate = Route.useNavigate()
  const update = useUpdateProject(project.projectId)
  const remove = useDeleteProject(project.projectId)
  const [confirming, setConfirming] = useState(false)
  const [dirtyFields, setDirtyFields] = useState<{ slug: boolean; platform: boolean }>({
    slug: false,
    platform: false,
  })
  const disabled = !project.canAdmin || update.isPending

  const save = async (payload: UpdateProjectArgs["payload"]) => {
    try {
      await update.mutateAsync(
        payload,
        mutationToast({
          success: t("project.details.saved"),
          error: t("project.details.failed"),
        }),
      )
    } catch {
      return
    }
  }

  return (
    <SettingsPage>
      <UnsavedChangesBlocker
        when={(dirtyFields.slug || dirtyFields.platform) && !remove.isSuccess}
      />
      <SettingsCard title={t("project.details.title")}>
        <EditableSettingsRow
          label={t("project.details.slug.label")}
          description={t("project.details.slug.description")}
          initialValue={project.slug}
          trim
          disabled={disabled}
          validate={(slug) =>
            Option.isSome(decodeSlug(slug)) ? undefined : t("projects.new.slug.invalid")
          }
          onDirtyChange={(dirty) => {
            setDirtyFields((prev) => (prev.slug === dirty ? prev : { ...prev, slug: dirty }))
          }}
          onSave={(slug) => save({ slug })}
        />
        <SettingsRow
          label={t("project.details.id.label")}
          description={t("project.details.id.description")}
        >
          <Input
            value={project.projectId}
            readOnly
            disabled
            size="lg"
            className="font-mono"
            aria-label={t("project.details.id.label")}
          />
        </SettingsRow>
        <EditableSettingsRow
          label={t("project.details.platform.label")}
          description={t("project.details.platform.description")}
          initialValue={Option.getOrElse(project.platform, () => "")}
          placeholder={t("projects.new.platform.placeholder")}
          disabled={disabled}
          onDirtyChange={(dirty) => {
            setDirtyFields((prev) =>
              prev.platform === dirty ? prev : { ...prev, platform: dirty },
            )
          }}
          onSave={(platform) => save({ platform })}
        />
      </SettingsCard>

      <SettingsCard title={t("project.remove.title")}>
        <SettingsRow
          label={t("project.remove.label")}
          description={t("project.remove.description")}
        >
          <Button
            variant="destructive"
            disabled={!project.canAdmin}
            onClick={() => {
              setConfirming(true)
            }}
          >
            {t("project.remove.action")}
          </Button>
        </SettingsRow>
      </SettingsCard>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("project.remove.confirmTitle")}
        description={t("project.remove.confirmDescription", { slug: project.slug })}
        confirmLabel={t("project.remove.action")}
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(
            undefined,
            mutationToast({
              error: t("project.remove.failed"),
              onSuccess: () => void navigate({ to: "/settings/organization/projects" }),
            }),
          )
        }}
      />
    </SettingsPage>
  )
}
