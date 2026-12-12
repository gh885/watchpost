import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { Option } from "effect"
import { useTranslation } from "react-i18next"
import type { ProjectListItem } from "@watchpost/contract"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Input,
  toast,
} from "@/index.ts"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useDeleteProject, useUpdateProject } from "#/domains/projects/admin.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage, SettingsRow } from "#/domains/settings/SettingsCard.tsx"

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
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)

  return (
    <>
      <PageHeader title={t("project.general.title")} />
      {projects.isPending || projects.isError || project === undefined ? (
        <div className="p-4">
          <QueryState
            pending={projects.isPending}
            error={projects.isError ? projects.error : undefined}
            onRetry={() => {
              void projects.refetch()
            }}
          />
        </div>
      ) : (
        <Settings key={`${project.slug}:${project.teamIds.join(",")}`} project={project} />
      )}
    </>
  )
}

function Settings({ project }: { readonly project: ProjectListItem }) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const navigate = useNavigate()
  const organization = useActiveOrganization()
  const update = useUpdateProject(
    organization.userId,
    organization.organizationId,
    project.projectId,
  )
  const remove = useDeleteProject(
    organization.userId,
    organization.organizationId,
    project.projectId,
  )
  const [editedSlug, setEditedSlug] = useState<string | undefined>(undefined)
  const [editedPlatform, setEditedPlatform] = useState<string | undefined>(undefined)
  const [confirming, setConfirming] = useState(false)
  const slug = editedSlug ?? project.slug
  const platform = editedPlatform ?? Option.getOrElse(project.platform, () => "")

  return (
    <SettingsPage>
      <SettingsCard title={t("project.details.title")}>
        <SettingsRow
          label={t("project.details.slug.label")}
          description={t("project.details.slug.description")}
        >
          <Input
            value={slug}
            disabled={!project.canAdmin || update.isPending}
            onChange={(event) => {
              setEditedSlug(event.target.value)
            }}
            size="lg"
            className="min-w-0 flex-1"
            aria-label={t("project.details.slug.label")}
          />
          <Button
            disabled={!project.canAdmin || update.isPending || slug.trim() === project.slug}
            onClick={() => {
              update.mutate(
                { slug: slug.trim() },
                {
                  onSuccess: () => {
                    setEditedSlug(undefined)
                    toast.add({ title: t("project.details.saved") })
                  },
                  onError: () => {
                    toast.add({ title: t("project.details.failed") })
                  },
                },
              )
            }}
          >
            {tc("actions.save")}
          </Button>
        </SettingsRow>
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
        <SettingsRow
          label={t("project.details.platform.label")}
          description={t("project.details.platform.description")}
        >
          <Input
            value={platform}
            disabled={!project.canAdmin || update.isPending}
            placeholder={t("projects.new.platform.placeholder")}
            onChange={(event) => {
              setEditedPlatform(event.target.value)
            }}
            size="lg"
            className="min-w-0 flex-1"
            aria-label={t("project.details.platform.label")}
          />
          <Button
            disabled={
              !project.canAdmin ||
              update.isPending ||
              platform === Option.getOrElse(project.platform, () => "")
            }
            onClick={() => {
              update.mutate(
                { platform },
                {
                  onSuccess: () => {
                    setEditedPlatform(undefined)
                    toast.add({ title: t("project.details.saved") })
                  },
                  onError: () => {
                    toast.add({ title: t("project.details.failed") })
                  },
                },
              )
            }}
          >
            {tc("actions.save")}
          </Button>
        </SettingsRow>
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

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("project.remove.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("project.remove.confirmDescription", { slug: project.slug })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                remove.mutate(undefined, {
                  onSuccess: () => {
                    void navigate({ to: "/settings/organization/projects" })
                  },
                  onError: () => {
                    toast.add({ title: t("project.remove.failed") })
                  },
                })
              }}
            >
              {t("project.remove.action")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsPage>
  )
}
