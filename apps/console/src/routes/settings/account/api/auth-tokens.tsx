import { createFileRoute } from "@tanstack/react-router"
import type { AuthScope } from "@watchpost/identity"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  tokenQueries,
  useCreateToken,
  useRevokeToken,
  useTokens,
} from "#/domains/account/tokens.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsPage, SettingsToolbar } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { CopyableInput } from "#/shared/ui/CopyableInput.tsx"
import {
  Alert,
  AlertDescription,
  AppForm,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useAppForm,
} from "@/index.ts"

export const Route = createFileRoute("/settings/account/api/auth-tokens")({
  loader: ({ context }) => context.queryClient.query(tokenQueries.list()),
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
type PermissionLevels = Readonly<Record<string, PermissionLevel>>
type TokenDialog =
  | { readonly kind: "idle" | "create" }
  | { readonly kind: "issued"; readonly token: string }
  | { readonly kind: "revoke"; readonly tokenId: string }

const INITIAL_LEVELS: PermissionLevels = {}
const INITIAL_PROJECT_IDS: string[] = []

const collectScopes = (levels: PermissionLevels): readonly AuthScope[] =>
  PERMISSION_GROUPS.flatMap(([id, list]) => {
    const level = levels[id] ?? "none"
    return level === "none"
      ? []
      : list.filter((scope) => (level === "read" ? scope.endsWith(":read") : true))
  })

const parseExpiryDays = (raw: string): number | undefined => {
  const trimmed = raw.trim()
  if (trimmed === "") return undefined
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  return Number.parseInt(trimmed, 10)
}

function TokensRoute() {
  const { t, i18n } = useTranslation("settings")
  const { projects } = useProjects()
  const tokens = useTokens()
  const create = useCreateToken()
  const revoke = useRevokeToken()
  const [dialog, setDialog] = useState<TokenDialog>({ kind: "idle" })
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
          {tokens.data.tokens.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("tokens.empty")}</EmptyTitle>
                <EmptyDescription>{t("tokens.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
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
                  {Option.match(token.expiresAt, {
                    onNone: () => t("tokens.never"),
                    onSome: (expiresAt) => formatTime(expiresAt, i18n.language),
                  })}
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

      {dialog.kind === "create" && (
        <CreateTokenDialog
          projects={projects}
          onClose={close}
          onSubmit={async (payload) => {
            try {
              await create.mutateAsync(
                payload,
                mutationToast({
                  error: t("tokens.createFailed"),
                  onSuccess: (result) => {
                    setDialog({ kind: "issued", token: result.token })
                  },
                }),
              )
            } catch {
              return
            }
          }}
        />
      )}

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
          revoke.mutate(
            dialog.tokenId,
            mutationToast({
              success: t("tokens.revoked"),
              error: t("tokens.revokeFailed"),
              onSuccess: close,
            }),
          )
        }}
      />
    </>
  )
}

function CreateTokenDialog(p: {
  readonly projects: readonly { readonly projectId: string; readonly slug: string }[]
  readonly onClose: () => void
  readonly onSubmit: (payload: {
    readonly name?: string
    readonly scopes: readonly AuthScope[]
    readonly projectIds: readonly string[]
    readonly expiresInDays?: number
  }) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")

  const permissionLabels: Record<(typeof PERMISSION_GROUPS)[number][0], string> = {
    organization: t("tokens.permissions.organization"),
    project: t("tokens.permissions.project"),
    team: t("tokens.permissions.team"),
    member: t("tokens.permissions.member"),
    event: t("tokens.permissions.event"),
    alert: t("tokens.permissions.alert"),
  }
  const levelLabels: Record<PermissionLevel, string> = {
    none: t("tokens.permissions.none"),
    read: t("tokens.permissions.read"),
    write: t("tokens.permissions.write"),
  }

  const form = useAppForm({
    defaultValues: {
      name: "",
      levels: INITIAL_LEVELS,
      projectIds: INITIAL_PROJECT_IDS,
      expiresInDays: "",
    },
    onSubmit: async ({ value }) => {
      const trimmedName = value.name.trim()
      const scopes = collectScopes(value.levels)
      const days = parseExpiryDays(value.expiresInDays)
      await p.onSubmit({
        ...(trimmedName === "" ? {} : { name: trimmedName }),
        scopes,
        projectIds: value.projectIds,
        ...(days === undefined || Number.isNaN(days) ? {} : { expiresInDays: days }),
      })
    },
  })

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) p.onClose()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tokens.create")}</DialogTitle>
          <DialogDescription>{t("tokens.createDescription")}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label={t("tokens.name.label")}
                placeholder={t("tokens.name.placeholder")}
              />
            )}
          </form.AppField>
          <form.AppField
            name="levels"
            validators={{
              onDynamic: ({ value }) =>
                collectScopes(value).length > 0 ? undefined : t("tokens.previewEmpty"),
            }}
          >
            {(field) => {
              const scopes = collectScopes(field.state.value)
              return (
                <field.FieldControl label={t("tokens.permissions.label")}>
                  {({ invalid, describedBy }) => (
                    <>
                      <div className="divide-y rounded-lg border">
                        {PERMISSION_GROUPS.map(([id]) => {
                          const currentLevel = field.state.value[id] ?? "none"
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-4 px-3 py-2"
                            >
                              <span className="text-sm">{permissionLabels[id]}</span>
                              <Select
                                value={currentLevel}
                                onValueChange={(next) => {
                                  field.handleChange({
                                    ...field.state.value,
                                    [id]: next === "read" || next === "write" ? next : "none",
                                  })
                                }}
                                onOpenChange={(open) => {
                                  if (!open) field.handleBlur()
                                }}
                              >
                                <SelectTrigger
                                  size="sm"
                                  className="w-40"
                                  aria-label={permissionLabels[id]}
                                  aria-invalid={invalid}
                                  aria-describedby={describedBy}
                                >
                                  <SelectValue>{levelLabels[currentLevel]}</SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">{levelLabels.none}</SelectItem>
                                  <SelectItem value="read">{levelLabels.read}</SelectItem>
                                  <SelectItem value="write">{levelLabels.write}</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          )
                        })}
                      </div>
                      {scopes.length > 0 ? (
                        <p className="font-mono text-xs text-muted-foreground">
                          {scopes.join(", ")}
                        </p>
                      ) : invalid ? null : (
                        <p className="font-mono text-xs text-muted-foreground">
                          {t("tokens.previewEmpty")}
                        </p>
                      )}
                    </>
                  )}
                </field.FieldControl>
              )
            }}
          </form.AppField>
          <form.AppField name="projectIds">
            {(field) => {
              const selectedProjects = new Set(field.state.value)
              return (
                <field.FieldControl
                  label={t("tokens.projects.label")}
                  description={t("tokens.projects.description")}
                >
                  <div className="flex max-h-40 flex-col gap-2 overflow-y-auto">
                    {p.projects.map((project) => (
                      <div key={project.projectId} className="flex items-center gap-2">
                        <Checkbox
                          id={`token-project-${project.projectId}`}
                          checked={selectedProjects.has(project.projectId)}
                          onCheckedChange={(checked) => {
                            const next = checked
                              ? [...field.state.value, project.projectId]
                              : field.state.value.filter((id) => id !== project.projectId)
                            field.handleChange(next)
                          }}
                        />
                        <Label htmlFor={`token-project-${project.projectId}`}>{project.slug}</Label>
                      </div>
                    ))}
                  </div>
                </field.FieldControl>
              )
            }}
          </form.AppField>
          <form.AppField
            name="expiresInDays"
            validators={{
              onDynamic: ({ value }) => {
                const days = parseExpiryDays(value)
                if (days === undefined) return undefined
                return Number.isFinite(days) && days >= 1 && days <= 365
                  ? undefined
                  : t("tokens.expiry.invalid")
              },
            }}
          >
            {(field) => (
              <field.TextField
                label={t("tokens.expiry.label")}
                placeholder={t("tokens.expiry.placeholder")}
                type="number"
                min={1}
                max={365}
              />
            )}
          </form.AppField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={p.onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton>{t("tokens.create")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
