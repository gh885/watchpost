import { IconDelete } from "@sentry/icons/delete"
import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ProjectKeyConfigDialog } from "#/domains/projects/ProjectKeyConfigDialog.tsx"
import {
  projectKeyQueries,
  useCreateProjectKey,
  useDeleteProjectKey,
  useProjects,
  useUpdateProjectKey,
} from "#/domains/projects/queries.ts"
import { copyWithToast } from "#/shared/clipboard.ts"
import { formatTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { CopyableInput } from "@/components/copyable-input.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage, SettingsToolbar } from "@/components/settings-card.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Separator } from "@/components/ui/separator.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/keys")({
  loader: ({ context, params }) =>
    context.queryClient.query(projectKeyQueries.list(params.projectId)),
  head: pageHead("settings:keys.title"),
  component: ProjectKeysRoute,
})

type KeyDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "configure" | "delete"; readonly publicKey: string }

function ProjectKeysRoute() {
  const { projectId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const canAdmin = useProjects(projectId).project?.canAdmin ?? false
  const keys = useSuspenseQuery(projectKeyQueries.list(projectId))
  const create = useCreateProjectKey(projectId)
  const remove = useDeleteProjectKey(projectId)
  const update = useUpdateProjectKey(projectId)
  const [dialog, setDialog] = useState<KeyDialogState>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
  }
  const selectedKey =
    dialog.kind === "configure"
      ? keys.data.keys.find((candidate) => candidate.publicKey === dialog.publicKey)
      : undefined

  return (
    <>
      <PageHeader title={t("keys.title")} />
      <SettingsPage>
        <SettingsToolbar
          actions={
            <Button
              size="sm"
              disabled={!canAdmin || create.isPending}
              onClick={() => {
                create.mutate(
                  undefined,
                  mutationToast({ success: t("keys.created"), error: t("keys.createFailed") }),
                )
              }}
            >
              {t("keys.generate")}
            </Button>
          }
        >
          <p className="text-sm text-muted-foreground">{t("keys.description")}</p>
        </SettingsToolbar>
        {keys.data.keys.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("keys.empty")}</EmptyTitle>
              <EmptyDescription>{t("keys.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          keys.data.keys.map((key) => (
            <Card key={key.publicKey} size="sm">
              <CardHeader className="items-center">
                <CardTitle className="flex min-w-0 items-center gap-2 font-sans text-xs font-medium uppercase">
                  <span className="truncate">
                    {Option.getOrElse(key.name, () => t("keys.unnamed"))}
                  </span>
                  {!key.enabled && <Badge variant="outline">{t("keys.disabled")}</Badge>}
                  <span className="font-normal text-muted-foreground normal-case">
                    {formatTime(key.createdAt, i18n.language)}
                  </span>
                </CardTitle>
                <CardAction>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canAdmin}
                      onClick={() => {
                        setDialog({ kind: "configure", publicKey: key.publicKey })
                      }}
                    >
                      {t("keys.configure")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canAdmin || update.isPending}
                      onClick={() => {
                        update.mutate(
                          { publicKey: key.publicKey, enabled: !key.enabled },
                          mutationToast({
                            success: t("keys.updated"),
                            error: t("keys.updateFailed"),
                          }),
                        )
                      }}
                    >
                      {key.enabled ? t("keys.disable") : t("keys.enable")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t("keys.delete")}
                      disabled={!canAdmin || remove.isPending}
                      onClick={() => {
                        setDialog({ kind: "delete", publicKey: key.publicKey })
                      }}
                    >
                      <IconDelete aria-hidden="true" />
                    </Button>
                  </div>
                </CardAction>
              </CardHeader>
              <Separator />
              <CardContent className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground uppercase">
                  {t("keys.dsn.label")}
                </span>
                <CopyableInput
                  id={`dsn-${key.publicKey}`}
                  value={key.dsn}
                  copyLabel={t("keys.dsn.copy")}
                  onCopy={() => void copyWithToast(key.dsn, t("keys.copied"), t("keys.copyFailed"))}
                />
                <p className="text-xs text-muted-foreground">{t("keys.dsn.description")}</p>
              </CardContent>
            </Card>
          ))
        )}
      </SettingsPage>

      {selectedKey !== undefined && (
        <ProjectKeyConfigDialog
          key={selectedKey.publicKey}
          projectKey={{
            publicKey: selectedKey.publicKey,
            name: Option.getOrElse(selectedKey.name, () => ""),
            enabled: selectedKey.enabled,
          }}
          canAdmin={canAdmin}
          onClose={close}
          onSubmit={async (patch) => {
            try {
              await update.mutateAsync(
                patch,
                mutationToast({
                  success: t("keys.saved"),
                  error: t("keys.saveFailed"),
                  onSuccess: close,
                }),
              )
            } catch {
              return
            }
          }}
        />
      )}

      <ConfirmDialog
        open={dialog.kind === "delete"}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        title={t("keys.deleteTitle")}
        description={t("keys.deleteDescription")}
        confirmLabel={t("keys.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (dialog.kind === "delete") {
            remove.mutate(
              dialog.publicKey,
              mutationToast({
                success: t("keys.deleted"),
                error: t("keys.deleteFailed"),
                onSuccess: close,
              }),
            )
          }
        }}
      />
    </>
  )
}
