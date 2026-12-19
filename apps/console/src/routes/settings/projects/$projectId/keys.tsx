import { IconDelete } from "@sentry/icons/delete"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  useCreateProjectKey,
  useDeleteProjectKey,
  useProjectKeys,
  useUpdateProjectKey,
} from "#/domains/projects/admin.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsPage, SettingsToolbar } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { CopyableInput } from "#/shared/ui/CopyableInput.tsx"
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Switch,
} from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/keys")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:keys.title") }],
  }),
  component: ProjectKeysRoute,
})

type KeyDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "configure" | "delete"; readonly publicKey: string }

function ProjectKeysRoute() {
  const { projectId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const canAdmin = useProjects(projectId).project?.canAdmin ?? false
  const keys = useProjectKeys(projectId)
  const create = useCreateProjectKey(projectId)
  const remove = useDeleteProjectKey(projectId)
  const update = useUpdateProjectKey(projectId)
  const [dialog, setDialog] = useState<KeyDialogState>({ kind: "idle" })
  const [configRun, setConfigRun] = useState(0)
  const close = () => {
    setDialog({ kind: "idle" })
  }
  const selectedKey =
    dialog.kind === "configure"
      ? keys.data?.keys.find((candidate) => candidate.publicKey === dialog.publicKey)
      : undefined

  return (
    <>
      <PageHeader title={t("keys.title")} />
      <QueryBoundary
        query={keys}
        isEmpty={(d) => d.keys.length === 0}
        emptyTitle={t("keys.empty")}
        emptyDescription={t("keys.emptyDescription")}
      >
        {(data) => (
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
            {data.keys.map((key) => (
              <section key={key.publicKey} className="overflow-hidden rounded-md border bg-card">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <h2 className="truncate text-xs font-medium text-foreground uppercase">
                      {Option.getOrElse(key.name, () => t("keys.unnamed"))}
                    </h2>
                    {!key.enabled && <Badge variant="outline">{t("keys.disabled")}</Badge>}
                    <span className="text-xs text-muted-foreground">
                      {formatTime(key.createdAt, i18n.language)}
                    </span>
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canAdmin}
                      onClick={() => {
                        setConfigRun((count) => count + 1)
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
                </header>
                <div className="flex flex-col gap-2 px-4 py-4">
                  <span className="text-xs font-medium text-muted-foreground uppercase">
                    {t("keys.dsn.label")}
                  </span>
                  <CopyableInput
                    id={`dsn-${key.publicKey}`}
                    value={key.dsn}
                    copyLabel={t("keys.dsn.copy")}
                    onCopy={() =>
                      void copyWithToast(key.dsn, t("keys.copied"), t("keys.copyFailed"))
                    }
                  />
                  <p className="text-xs text-muted-foreground">{t("keys.dsn.description")}</p>
                </div>
              </section>
            ))}
          </SettingsPage>
        )}
      </QueryBoundary>

      <KeyConfigDialog
        key={configRun}
        projectId={projectId}
        projectKey={
          selectedKey === undefined
            ? undefined
            : {
                publicKey: selectedKey.publicKey,
                name: Option.getOrUndefined(selectedKey.name),
                enabled: selectedKey.enabled,
              }
        }
        canAdmin={canAdmin}
        onClose={close}
      />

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
              mutationToast({ success: t("keys.deleted"), onSuccess: close }),
            )
          }
        }}
      />
    </>
  )
}

function KeyConfigDialog(p: {
  readonly projectId: string
  readonly projectKey:
    | {
        readonly publicKey: string
        readonly name?: string | undefined
        readonly enabled: boolean
      }
    | undefined
  readonly canAdmin: boolean
  readonly onClose: () => void
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const update = useUpdateProjectKey(p.projectId)
  const initialName = p.projectKey?.name ?? ""
  const initialEnabled = p.projectKey?.enabled ?? true
  const [name, setName] = useState(initialName)
  const [enabled, setEnabled] = useState(initialEnabled)

  return (
    <Dialog
      open={p.projectKey !== undefined}
      onOpenChange={(open) => {
        if (!open) p.onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("keys.configure")}</DialogTitle>
          <DialogDescription>{t("keys.configureDescription")}</DialogDescription>
        </DialogHeader>
        {p.projectKey !== undefined && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="key-name">{t("keys.name.label")}</Label>
              <Input
                id="key-name"
                value={name}
                disabled={!p.canAdmin}
                onChange={(e) => {
                  setName(e.target.value)
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <Label htmlFor="key-enabled">{t("keys.enabledLabel")}</Label>
                <p className="text-xs text-muted-foreground">{t("keys.enabledDescription")}</p>
              </div>
              <Switch
                id="key-enabled"
                checked={enabled}
                disabled={!p.canAdmin}
                onCheckedChange={setEnabled}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>{t("keys.publicKey")}</Label>
              <span className="font-mono text-xs break-all text-muted-foreground">
                {p.projectKey.publicKey}
              </span>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={p.onClose}>
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={!p.canAdmin || update.isPending}
            onClick={() => {
              if (p.projectKey === undefined) return
              update.mutate(
                {
                  publicKey: p.projectKey.publicKey,
                  ...(name === initialName ? {} : { name }),
                  ...(enabled === initialEnabled ? {} : { enabled }),
                },
                mutationToast({
                  success: t("keys.saved"),
                  error: t("keys.saveFailed"),
                  onSuccess: p.onClose,
                }),
              )
            }}
          >
            {tc("actions.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
