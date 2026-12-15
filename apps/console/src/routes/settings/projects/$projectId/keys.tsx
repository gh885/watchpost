import { IconCopy } from "@sentry/icons/copy"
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
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  InputGroup,
  InputGroupButton,
  InputGroupInput,
  Label,
  Skeleton,
  Switch,
  toast,
} from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/keys")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:keys.title") }],
  }),
  component: ProjectKeysRoute,
})

type KeyDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "configure"; readonly publicKey: string }
  | { readonly kind: "delete"; readonly publicKey: string }

function ProjectKeysRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const { i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(projectId, { autoSelect: false })
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)
  const keys = useProjectKeys(projectId)
  const create = useCreateProjectKey(projectId)
  const remove = useDeleteProjectKey(projectId)
  const update = useUpdateProjectKey(projectId)
  const [dialog, setDialog] = useState<KeyDialogState>({ kind: "idle" })
  const canAdmin = project?.canAdmin ?? false

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.add({ title: t("keys.copied") })
    } catch {
      toast.add({ title: t("keys.copyFailed") })
    }
  }

  return (
    <>
      <PageHeader title={t("keys.title")} />
      {keys.isPending || keys.isError ? (
        <div className="p-4">
          <QueryState
            pending={keys.isPending}
            error={keys.isError ? keys.error : undefined}
            onRetry={() => {
              void keys.refetch()
            }}
          />
        </div>
      ) : keys.data.keys.length === 0 ? (
        <div className="p-4">
          <QueryState emptyTitle={t("keys.empty")} emptyDescription={t("keys.emptyDescription")} />
        </div>
      ) : (
        <SettingsPage>
          <SettingsToolbar
            actions={
              <Button
                size="sm"
                disabled={!canAdmin || create.isPending}
                onClick={() => {
                  create.mutate(Option.none(), {
                    onSuccess: () => {
                      toast.add({ title: t("keys.created") })
                    },
                    onError: () => {
                      toast.add({ title: t("keys.createFailed") })
                    },
                  })
                }}
              >
                {t("keys.generate")}
              </Button>
            }
          >
            <p className="text-sm text-muted-foreground">{t("keys.description")}</p>
          </SettingsToolbar>
          {keys.data.keys.map((key) => (
            <section key={key.publicKey} className="overflow-hidden rounded-md border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="truncate text-xs font-medium text-foreground uppercase">
                    {Option.getOrElse(key.name, () => t("keys.unnamed"))}
                  </h2>
                  {key.enabled ? null : <Badge variant="outline">{t("keys.disabled")}</Badge>}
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
                        {
                          publicKey: key.publicKey,
                          name: Option.none(),
                          enabled: Option.some(!key.enabled),
                        },
                        {
                          onSuccess: () => {
                            toast.add({ title: t("keys.updated") })
                          },
                          onError: () => {
                            toast.add({ title: t("keys.updateFailed") })
                          },
                        },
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
                <InputGroup>
                  <InputGroupInput
                    id={`dsn-${key.publicKey}`}
                    value={key.dsn}
                    readOnly
                    className="font-mono text-xs"
                  />
                  <InputGroupButton
                    aria-label={t("keys.dsn.copy")}
                    onClick={() => {
                      void copy(key.dsn)
                    }}
                  >
                    <IconCopy aria-hidden="true" />
                  </InputGroupButton>
                </InputGroup>
                <p className="text-xs text-muted-foreground">{t("keys.dsn.description")}</p>
              </div>
            </section>
          ))}
        </SettingsPage>
      )}

      <KeyConfigDialog
        projectId={projectId}
        publicKey={dialog.kind === "configure" ? dialog.publicKey : undefined}
        onClose={() => {
          setDialog({ kind: "idle" })
        }}
        canAdmin={canAdmin}
      />

      <AlertDialog
        open={dialog.kind === "delete"}
        onOpenChange={(open) => {
          if (!open) setDialog({ kind: "idle" })
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("keys.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("keys.deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (dialog.kind !== "delete") return
                remove.mutate(dialog.publicKey, {
                  onSuccess: () => {
                    setDialog({ kind: "idle" })
                    toast.add({ title: t("keys.deleted") })
                  },
                })
              }}
            >
              {t("keys.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function KeyConfigDialog({
  projectId,
  publicKey,
  canAdmin,
  onClose,
}: {
  readonly projectId: string
  readonly publicKey: string | undefined
  readonly canAdmin: boolean
  readonly onClose: () => void
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const keys = useProjectKeys(projectId)
  const update = useUpdateProjectKey(projectId)
  const key = keys.data?.keys.find((candidate) => candidate.publicKey === publicKey)
  const [name, setName] = useState<string | undefined>(undefined)
  const [enabled, setEnabled] = useState<boolean | undefined>(undefined)
  const currentName = name ?? Option.getOrNull(key?.name ?? Option.none()) ?? ""
  const currentEnabled = enabled ?? key?.enabled ?? true

  return (
    <Dialog
      open={publicKey !== undefined && key !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          setName(undefined)
          setEnabled(undefined)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("keys.configure")}</DialogTitle>
          <DialogDescription>{t("keys.configureDescription")}</DialogDescription>
        </DialogHeader>
        {key === undefined ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="key-name">{t("keys.name.label")}</Label>
              <Input
                id="key-name"
                value={currentName}
                disabled={!canAdmin}
                onChange={(event) => {
                  setName(event.target.value)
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
                checked={currentEnabled}
                disabled={!canAdmin}
                onCheckedChange={(checked) => {
                  setEnabled(checked)
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>{t("keys.publicKey")}</Label>
              <span className="font-mono text-xs break-all text-muted-foreground">
                {key.publicKey}
              </span>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setName(undefined)
              setEnabled(undefined)
              onClose()
            }}
          >
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={!canAdmin || update.isPending}
            onClick={() => {
              if (key === undefined) return
              update.mutate(
                {
                  publicKey: key.publicKey,
                  name: name === undefined ? Option.none() : Option.some(name),
                  enabled: enabled === undefined ? Option.none() : Option.some(enabled),
                },
                {
                  onSuccess: () => {
                    toast.add({ title: t("keys.saved") })
                    setName(undefined)
                    setEnabled(undefined)
                    onClose()
                  },
                  onError: () => {
                    toast.add({ title: t("keys.saveFailed") })
                  },
                },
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
