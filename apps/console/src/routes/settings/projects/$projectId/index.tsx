import { createFileRoute, useNavigate } from "@tanstack/react-router"
import type { ProjectListItem, UpdateProjectArgs } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useDeleteProject, useUpdateProject } from "#/domains/projects/admin.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage, SettingsRow } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { Button, Input, toast } from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:project.title") }],
  }),
  component: ProjectSettingsRoute,
})

function ProjectSettingsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const projects = useProjects(projectId, { autoSelect: false })
  const { project } = projects

  return (
    <>
      <PageHeader title={t("project.general.title")} />
      <QueryBoundary query={projects} isEmpty={() => project === undefined}>
        {() =>
          project === undefined ? null : (
            <Settings key={`${project.slug}:${project.teamIds.join(",")}`} project={project} />
          )
        }
      </QueryBoundary>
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
  readonly onSave: (value: string, reset: () => void) => void
}) {
  const { t: tc } = useTranslation("common")
  const [edited, setEdited] = useState<string | undefined>(undefined)
  const value = edited ?? p.initialValue
  const normalized = p.trim === true ? value.trim() : value

  return (
    <SettingsRow label={p.label} description={p.description}>
      <Input
        value={value}
        disabled={p.disabled}
        placeholder={p.placeholder}
        onChange={(e) => {
          setEdited(e.target.value)
        }}
        size="lg"
        className="min-w-0 flex-1"
        aria-label={p.label}
      />
      <Button
        disabled={p.disabled || normalized === p.initialValue}
        onClick={() => {
          p.onSave(normalized, () => {
            setEdited(undefined)
          })
        }}
      >
        {tc("actions.save")}
      </Button>
    </SettingsRow>
  )
}

function Settings({ project }: { readonly project: ProjectListItem }) {
  const { t } = useTranslation("settings")
  const navigate = useNavigate()
  const { userId, organizationId } = useActiveOrganization()
  const update = useUpdateProject(userId, organizationId, project.projectId)
  const remove = useDeleteProject(userId, organizationId, project.projectId)
  const [confirming, setConfirming] = useState(false)
  const disabled = !project.canAdmin || update.isPending

  const save = (payload: UpdateProjectArgs["payload"], reset: () => void) => {
    update.mutate(payload, {
      onSuccess: () => {
        reset()
        toast.add({ title: t("project.details.saved") })
      },
      onError: () => void toast.add({ title: t("project.details.failed") }),
    })
  }

  return (
    <SettingsPage>
      <SettingsCard title={t("project.details.title")}>
        <EditableSettingsRow
          label={t("project.details.slug.label")}
          description={t("project.details.slug.description")}
          initialValue={project.slug}
          trim
          disabled={disabled}
          onSave={(slug, reset) => {
            save({ slug }, reset)
          }}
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
          onSave={(platform, reset) => {
            save({ platform }, reset)
          }}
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
          remove.mutate(undefined, {
            onSuccess: () => void navigate({ to: "/settings/organization/projects" }),
            onError: () => void toast.add({ title: t("project.remove.failed") }),
          })
        }}
      />
    </SettingsPage>
  )
}
