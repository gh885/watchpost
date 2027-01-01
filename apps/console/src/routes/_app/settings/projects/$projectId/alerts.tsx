import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { AlertRuleView } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { AlertDeliveriesCard } from "#/domains/alerts/AlertDeliveriesCard.tsx"
import { AlertHitsCard } from "#/domains/alerts/AlertHitsCard.tsx"
import { AlertRuleDialog } from "#/domains/alerts/AlertRuleDialog.tsx"
import { AlertRulesCard } from "#/domains/alerts/AlertRulesCard.tsx"
import {
  alertQueries,
  useCreateAlertRule,
  useDeleteAlertRule,
  useUpdateAlertRule,
} from "#/domains/alerts/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsPage } from "@/components/settings-card.tsx"

export const Route = createFileRoute("/_app/settings/projects/$projectId/alerts")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.query(alertQueries.rules(params.projectId)),
      context.queryClient.query(alertQueries.hits(params.projectId)),
      context.queryClient.query(alertQueries.deliveries(params.projectId)),
    ])
  },
  head: pageHead("settings:alerts.title"),
  component: ProjectAlertsRoute,
})

type AlertDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit" | "delete"; readonly rule: AlertRuleView }

function ProjectAlertsRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const canAdmin = useProjects(projectId).project?.canAdmin ?? false
  const rules = useSuspenseQuery(alertQueries.rules(projectId))
  const hits = useSuspenseQuery(alertQueries.hits(projectId))
  const create = useCreateAlertRule(projectId)
  const update = useUpdateAlertRule(projectId)
  const remove = useDeleteAlertRule(projectId)
  const [dialog, setDialog] = useState<AlertDialogState>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
  }

  return (
    <>
      <PageHeader title={t("alerts.title")} />
      <SettingsPage>
        <AlertRulesCard
          rules={rules.data.rules}
          canAdmin={canAdmin}
          busy={update.isPending}
          onCreate={() => {
            setDialog({ kind: "create" })
          }}
          onToggle={(rule, enabled) => {
            update.mutate(
              {
                ruleId: rule.id,
                payload: {
                  name: rule.name,
                  environment: rule.environment,
                  condition: rule.condition,
                  throttleSeconds: rule.throttleSeconds,
                  enabled,
                  actions: rule.actions,
                },
              },
              mutationToast({
                success: t("alerts.updated"),
                error: t("alerts.updateFailed"),
              }),
            )
          }}
          onEdit={(rule) => {
            setDialog({ kind: "edit", rule })
          }}
          onDelete={(rule) => {
            setDialog({ kind: "delete", rule })
          }}
        />

        <AlertHitsCard projectId={projectId} hits={hits.data.hits} />

        <AlertDeliveriesCard projectId={projectId} canAdmin={canAdmin} />
      </SettingsPage>

      {(dialog.kind === "create" || dialog.kind === "edit") && (
        <AlertRuleDialog
          key={dialog.kind === "create" ? "new" : dialog.rule.id}
          existing={dialog.kind === "edit" ? dialog.rule : undefined}
          onClose={close}
          onSubmit={async (payload) => {
            try {
              if (dialog.kind === "create") {
                await create.mutateAsync(
                  payload,
                  mutationToast({
                    success: t("alerts.created"),
                    error: t("alerts.createFailed"),
                    onSuccess: close,
                  }),
                )
              } else {
                await update.mutateAsync(
                  { ruleId: dialog.rule.id, payload },
                  mutationToast({
                    success: t("alerts.updated"),
                    error: t("alerts.updateFailed"),
                    onSuccess: close,
                  }),
                )
              }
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
        title={t("alerts.deleteTitle")}
        description={t("alerts.deleteDescription")}
        confirmLabel={t("alerts.rules.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (dialog.kind === "delete") {
            remove.mutate(
              dialog.rule.id,
              mutationToast({
                success: t("alerts.deleted"),
                error: t("alerts.deleteFailed"),
                onSuccess: close,
              }),
            )
          }
        }}
      />
    </>
  )
}
