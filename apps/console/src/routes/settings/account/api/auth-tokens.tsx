import { createFileRoute } from "@tanstack/react-router"
import type { AuthScope } from "@watchpost/identity"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { useCreateToken, useRevokeToken, useTokens } from "#/domains/account/tokens.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsPage, SettingsToolbar } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { CopyableInput } from "#/shared/ui/CopyableInput.tsx"
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/index.ts"

export const Route = createFileRoute("/settings/account/api/auth-tokens")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:tokens.title") }],
  }),
  component: TokensRoute,
})

const PERMISSION_GROUPS = [
  ["organization", ["org:read"]],
  ["project", ["project:read", "project:write"]],
  ["team", ["team:read"]],
  ["member", ["member:read"]],
  ["event", ["event:read", "event:write"]],
  ["alert", ["alert:read", "alert:write"]],
] as const satisfies readonly (readonly [string, readonly AuthScope[]])[]

type PermissionLevel = "none" | "read" | "write"
type TokenDialog =
  | { readonly kind: "idle" | "create" }
  | { readonly kind: "issued"; readonly token: string }
  | { readonly kind: "revoke"; readonly tokenId: string }

function TokensRoute() {
  const { t, i18n } = useTranslation("settings")
  const userId = authClient.useSession().data?.user.id
  const { projects } = useProjects(undefined, { autoSelect: false })
  const tokens = useTokens(userId)
  const create = useCreateToken(userId)
  const revoke = useRevokeToken(userId)
  const [dialog, setDialog] = useState<TokenDialog>({ kind: "idle" })
  const [createRun, setCreateRun] = useState(0)
  const close = () => {
    setDialog({ kind: "idle" })
  }

  return (
    <>
      <PageHeader title={t("tokens.title")} crumbs={[t("tokens.api")]} />
      <SettingsPage>
        <SettingsToolbar
          actions={
            <Button
              size="sm"
              onClick={() => {
                setCreateRun((count) => count + 1)
                setDialog({ kind: "create" })
              }}
            >
              {t("tokens.create")}
            </Button>
          }
        >
          <p className="text-sm text-muted-foreground">{t("tokens.description")}</p>
        </SettingsToolbar>
        <section className="overflow-hidden rounded-md border bg-card">
          <div className="console-token-grid border-b text-sm text-muted-foreground">
            {[
              t("tokens.columns.name"),
              t("tokens.columns.created"),
              t("tokens.columns.scopes"),
              t("tokens.columns.expires"),
            ].map((col) => (
              <span key={col} className="border-r px-4 py-3">
                {col}
              </span>
            ))}
            <span className="px-4 py-3" />
          </div>
          <QueryBoundary
            query={tokens}
            isEmpty={(d) => d.tokens.length === 0}
            emptyTitle={t("tokens.empty")}
            emptyDescription={t("tokens.emptyDescription")}
          >
            {(data) =>
              data.tokens.map((token) => (
                <div key={token.tokenId} className="console-token-grid border-b last:border-b-0">
                  <span className="truncate px-4 py-4">
                    {token.name === "" ? t("tokens.unnamed") : token.name}
                  </span>
                  <span className="px-4 py-4 tabular-nums">
                    {formatTime(token.createdAt, i18n.language)}
                  </span>
                  <span className="truncate px-4 py-4 font-mono text-xs">
                    {token.scopes.join(", ")}
                  </span>
                  <span className="px-4 py-4 tabular-nums">
                    {token.expiresAt._tag === "Some"
                      ? formatTime(token.expiresAt.value, i18n.language)
                      : t("tokens.never")}
                  </span>
                  <span className="flex items-center justify-end px-4 py-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDialog({ kind: "revoke", tokenId: token.tokenId })
                      }}
                    >
                      {t("tokens.revoke")}
                    </Button>
                  </span>
                </div>
              ))
            }
          </QueryBoundary>
        </section>
      </SettingsPage>

      <CreateTokenDialog
        key={createRun}
        open={dialog.kind === "create"}
        projects={projects}
        pending={create.isPending}
        onClose={close}
        onSubmit={(payload) => {
          create.mutate(payload, {
            onSuccess: (result) => {
              setDialog({ kind: "issued", token: result.token })
            },
            onError: () => {
              toast.add({ title: t("tokens.createFailed") })
            },
          })
        }}
      />

      <Dialog
        open={dialog.kind === "issued"}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("tokens.issued.title")}</DialogTitle>
          </DialogHeader>
          <Alert>
            <AlertDescription>{t("tokens.issued.warning")}</AlertDescription>
          </Alert>
          <CopyableInput
            value={dialog.kind === "issued" ? dialog.token : ""}
            copyLabel={t("tokens.issued.copy")}
            onCopy={() => {
              if (dialog.kind === "issued") {
                void copyWithToast(dialog.token, t("tokens.copied"), t("tokens.copyFailed"))
              }
            }}
          />
          <DialogFooter>
            <Button onClick={close}>{t("tokens.issued.confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={dialog.kind === "revoke"}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        title={t("tokens.revokeTitle")}
        description={t("tokens.revokeDescription")}
        confirmLabel={t("tokens.revoke")}
        pending={revoke.isPending}
        onConfirm={() => {
          if (dialog.kind !== "revoke") return
          revoke.mutate(dialog.tokenId, {
            onSuccess: () => {
              close()
              toast.add({ title: t("tokens.revoked") })
            },
            onError: () => void toast.add({ title: t("tokens.revokeFailed") }),
          })
        }}
      />
    </>
  )
}

function CreateTokenDialog(p: {
  readonly open: boolean
  readonly projects: readonly { readonly projectId: string; readonly slug: string }[]
  readonly pending: boolean
  readonly onClose: () => void
  readonly onSubmit: (payload: {
    readonly name: string | undefined
    readonly scopes: readonly AuthScope[]
    readonly projectIds: readonly string[]
    readonly expiresInDays: number | undefined
  }) => void
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const [name, setName] = useState("")
  const [levels, setLevels] = useState<Record<string, PermissionLevel>>({})
  const [projectIds, setProjectIds] = useState<readonly string[]>([])
  const [expiresInDays, setExpiresInDays] = useState("")
  const selectedProjects = new Set(projectIds)
  const scopes = PERMISSION_GROUPS.flatMap(([id, list]) => {
    const level = levels[id] ?? "none"
    return level === "none"
      ? []
      : list.filter((s) => (level === "read" ? s.endsWith(":read") : true))
  })
  const permissionLabels: Record<(typeof PERMISSION_GROUPS)[number][0], string> = {
    organization: t("tokens.permissions.organization"),
    project: t("tokens.permissions.project"),
    team: t("tokens.permissions.team"),
    member: t("tokens.permissions.member"),
    event: t("tokens.permissions.event"),
    alert: t("tokens.permissions.alert"),
  }

  return (
    <Dialog
      open={p.open}
      onOpenChange={(next) => {
        if (!next) p.onClose()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tokens.create")}</DialogTitle>
          <DialogDescription>{t("tokens.createDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="token-name">{t("tokens.name.label")}</Label>
            <Input
              id="token-name"
              value={name}
              placeholder={t("tokens.name.placeholder")}
              onChange={(e) => {
                setName(e.target.value)
              }}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label>{t("tokens.permissions.label")}</Label>
            <div className="divide-y rounded-lg border">
              {PERMISSION_GROUPS.map(([id]) => (
                <div key={id} className="flex items-center justify-between gap-4 px-3 py-2">
                  <span className="text-sm">{permissionLabels[id]}</span>
                  <Select
                    value={levels[id] ?? "none"}
                    onValueChange={(v) => {
                      setLevels((prev) => ({
                        ...prev,
                        [id]: v === "read" || v === "write" ? v : "none",
                      }))
                    }}
                  >
                    <SelectTrigger size="sm" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("tokens.permissions.none")}</SelectItem>
                      <SelectItem value="read">{t("tokens.permissions.read")}</SelectItem>
                      <SelectItem value="write">{t("tokens.permissions.write")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              {scopes.length === 0 ? t("tokens.previewEmpty") : scopes.join(", ")}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label>{t("tokens.projects.label")}</Label>
            <p className="text-xs text-muted-foreground">{t("tokens.projects.description")}</p>
            <div className="flex max-h-40 flex-col gap-2 overflow-y-auto">
              {p.projects.map((project) => (
                <div key={project.projectId} className="flex items-center gap-2">
                  <Checkbox
                    id={`token-project-${project.projectId}`}
                    checked={selectedProjects.has(project.projectId)}
                    onCheckedChange={(checked) => {
                      setProjectIds((prev) =>
                        checked
                          ? [...prev, project.projectId]
                          : prev.filter((id) => id !== project.projectId),
                      )
                    }}
                  />
                  <Label htmlFor={`token-project-${project.projectId}`}>{project.slug}</Label>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="token-expiry">{t("tokens.expiry.label")}</Label>
            <Input
              id="token-expiry"
              type="number"
              min={1}
              max={365}
              value={expiresInDays}
              placeholder={t("tokens.expiry.placeholder")}
              onChange={(e) => {
                setExpiresInDays(e.target.value)
              }}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={p.onClose}>
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={scopes.length === 0 || p.pending}
            onClick={() => {
              const days = Number.parseInt(expiresInDays, 10)
              p.onSubmit({
                name: name.trim() === "" ? undefined : name.trim(),
                scopes,
                projectIds,
                expiresInDays: Number.isNaN(days) ? undefined : days,
              })
            }}
          >
            {t("tokens.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
