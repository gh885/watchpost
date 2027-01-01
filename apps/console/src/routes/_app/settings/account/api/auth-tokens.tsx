import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Option, type Redacted } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { CreateTokenDialog } from "#/domains/account/CreateTokenDialog.tsx"
import { IssuedTokenDialog } from "#/domains/account/IssuedTokenDialog.tsx"
import { tokenQueries, useCreateToken, useRevokeToken } from "#/domains/account/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { formatTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage, SettingsToolbar } from "@/components/settings-card.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export const Route = createFileRoute("/_app/settings/account/api/auth-tokens")({
  loader: ({ context }) => context.queryClient.query(tokenQueries.list()),
  head: pageHead("settings:tokens.title"),
  component: TokensRoute,
})

type TokenDialog =
  | { readonly kind: "idle" | "create" }
  | { readonly kind: "issued"; readonly token: Redacted.Redacted }
  | { readonly kind: "revoke"; readonly tokenId: string }

function TokensRoute() {
  const { t, i18n } = useTranslation("settings")
  const { projects } = useProjects()
  const tokens = useSuspenseQuery(tokenQueries.list())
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

      <IssuedTokenDialog
        token={dialog.kind === "issued" ? dialog.token : undefined}
        onClose={close}
      />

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
