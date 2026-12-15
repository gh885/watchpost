import { IconCopy } from "@sentry/icons/copy"
import { createFileRoute } from "@tanstack/react-router"
import { ProjectIdSchema } from "@watchpost/contract"
import type { AuthScope } from "@watchpost/identity"
import { Schema } from "effect"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { useCreateToken, useRevokeToken, useTokens } from "#/domains/account/tokens.ts"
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
  InputGroup,
  InputGroupButton,
  InputGroupInput,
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
  {
    id: "organization",
    label: (t: TFunction<"settings">) => t("tokens.permissions.organization"),
    scopes: ["org:read"],
  },
  {
    id: "project",
    label: (t: TFunction<"settings">) => t("tokens.permissions.project"),
    scopes: ["project:read", "project:write"],
  },
  {
    id: "team",
    label: (t: TFunction<"settings">) => t("tokens.permissions.team"),
    scopes: ["team:read"],
  },
  {
    id: "member",
    label: (t: TFunction<"settings">) => t("tokens.permissions.member"),
    scopes: ["member:read"],
  },
  {
    id: "event",
    label: (t: TFunction<"settings">) => t("tokens.permissions.event"),
    scopes: ["event:read", "event:write"],
  },
  {
    id: "alert",
    label: (t: TFunction<"settings">) => t("tokens.permissions.alert"),
    scopes: ["alert:read", "alert:write"],
  },
] as const satisfies readonly {
  readonly id: string
  readonly label: (t: TFunction<"settings">) => string
  readonly scopes: readonly AuthScope[]
}[]

type PermissionLevel = "none" | "read" | "write"

const parseLevel = (value: string): PermissionLevel =>
  value === "read" || value === "write" ? value : "none"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const scopesOf = (levels: Record<string, PermissionLevel>): readonly AuthScope[] =>
  PERMISSION_GROUPS.flatMap((group) => {
    const level = levels[group.id] ?? "none"
    if (level === "none") return []
    return group.scopes.filter((scope) => (level === "read" ? scope.endsWith(":read") : true))
  })

type TokenDialog =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "issued"; readonly token: string }
  | { readonly kind: "revoke"; readonly tokenId: string }

function TokensRoute() {
  const { t, i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const { data: session } = authClient.useSession()
  const projects = useProjects(undefined, { autoSelect: false })
  const tokens = useTokens(session?.user.id)
  const create = useCreateToken(session?.user.id)
  const revoke = useRevokeToken(session?.user.id)
  const [dialog, setDialog] = useState<TokenDialog>({ kind: "idle" })
  const [name, setName] = useState("")
  const [levels, setLevels] = useState<Record<string, PermissionLevel>>({})
  const [projectIds, setProjectIds] = useState<readonly string[]>([])
  const selectedProjects = new Set(projectIds)
  const [expiresInDays, setExpiresInDays] = useState("")
  const scopes = scopesOf(levels)
  const canCreate = scopes.length > 0 && !create.isPending

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.add({ title: t("tokens.copied") })
    } catch {
      toast.add({ title: t("tokens.copyFailed") })
    }
  }

  const reset = () => {
    setName("")
    setLevels({})
    setProjectIds([])
    setExpiresInDays("")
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
            <span className="border-r px-4 py-3">{t("tokens.columns.name")}</span>
            <span className="border-r px-4 py-3">{t("tokens.columns.created")}</span>
            <span className="border-r px-4 py-3">{t("tokens.columns.scopes")}</span>
            <span className="border-r px-4 py-3">{t("tokens.columns.expires")}</span>
            <span className="px-4 py-3" />
          </div>
          {tokens.isPending || tokens.isError ? (
            <div className="px-4 py-4">
              <QueryState
                pending={tokens.isPending}
                error={tokens.isError ? tokens.error : undefined}
                onRetry={() => {
                  void tokens.refetch()
                }}
              />
            </div>
          ) : tokens.data.tokens.length === 0 ? (
            <div className="px-4 py-4">
              <QueryState
                emptyTitle={t("tokens.empty")}
                emptyDescription={t("tokens.emptyDescription")}
              />
            </div>
          ) : (
            tokens.data.tokens.map((token) => (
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
          )}
        </section>
      </SettingsPage>

      <Dialog
        open={dialog.kind === "create"}
        onOpenChange={(open) => {
          if (open) {
            setDialog({ kind: "create" })
          } else {
            setDialog({ kind: "idle" })
            reset()
          }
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
                onChange={(event) => {
                  setName(event.target.value)
                }}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>{t("tokens.permissions.label")}</Label>
              <div className="divide-y rounded-lg border">
                {PERMISSION_GROUPS.map((group) => (
                  <div key={group.id} className="flex items-center justify-between gap-4 px-3 py-2">
                    <span className="text-sm">{group.label(t)}</span>
                    <Select
                      value={levels[group.id] ?? "none"}
                      onValueChange={(value) => {
                        setLevels((previous) => ({
                          ...previous,
                          [group.id]: parseLevel(value ?? "none"),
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
                {projects.projects.map((project) => (
                  <div key={project.projectId} className="flex items-center gap-2">
                    <Checkbox
                      id={`token-project-${project.projectId}`}
                      checked={selectedProjects.has(project.projectId)}
                      onCheckedChange={(checked) => {
                        setProjectIds((previous) =>
                          checked
                            ? [...previous, project.projectId]
                            : previous.filter((id) => id !== project.projectId),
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
                onChange={(event) => {
                  setExpiresInDays(event.target.value)
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDialog({ kind: "idle" })
                reset()
              }}
            >
              {tc("actions.cancel")}
            </Button>
            <Button
              disabled={!canCreate}
              onClick={() => {
                const days = Number.parseInt(expiresInDays, 10)
                create.mutate(
                  {
                    name: name.trim() === "" ? undefined : name.trim(),
                    scopes,
                    projectIds: projectIds.map((projectId) => decodeProjectId(projectId)),
                    expiresInDays: Number.isNaN(days) ? undefined : days,
                  },
                  {
                    onSuccess: (result) => {
                      reset()
                      setDialog({ kind: "issued", token: result.token })
                    },
                    onError: () => {
                      toast.add({ title: t("tokens.createFailed") })
                    },
                  },
                )
              }}
            >
              {t("tokens.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog.kind === "issued"}
        onOpenChange={(open) => {
          if (!open) setDialog({ kind: "idle" })
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("tokens.issued.title")}</DialogTitle>
          </DialogHeader>
          <Alert>
            <AlertDescription>{t("tokens.issued.warning")}</AlertDescription>
          </Alert>
          <InputGroup>
            <InputGroupInput
              value={dialog.kind === "issued" ? dialog.token : ""}
              readOnly
              className="font-mono text-xs"
            />
            <InputGroupButton
              aria-label={t("tokens.issued.copy")}
              onClick={() => {
                if (dialog.kind === "issued") void copy(dialog.token)
              }}
            >
              <IconCopy aria-hidden="true" />
            </InputGroupButton>
          </InputGroup>
          <DialogFooter>
            <Button
              onClick={() => {
                setDialog({ kind: "idle" })
              }}
            >
              {t("tokens.issued.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={dialog.kind === "revoke"}
        onOpenChange={(open) => {
          if (!open) setDialog({ kind: "idle" })
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("tokens.revokeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("tokens.revokeDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (dialog.kind !== "revoke") return
                revoke.mutate(dialog.tokenId, {
                  onSuccess: () => {
                    setDialog({ kind: "idle" })
                    toast.add({ title: t("tokens.revoked") })
                  },
                  onError: () => {
                    toast.add({ title: t("tokens.revokeFailed") })
                  },
                })
              }}
            >
              {t("tokens.revoke")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
