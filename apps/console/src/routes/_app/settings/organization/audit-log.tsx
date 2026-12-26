import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/auth/organization.ts"
import { auditActionLabel, auditActorLabel } from "#/domains/audit/labels.ts"
import { auditQueries } from "#/domains/audit/queries.ts"
import { formatTime } from "#/shared/format.ts"
import { LoadMoreButton, QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SettingsCard, SettingsPage } from "#/shared/ui/SettingsCard.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

export const Route = createFileRoute("/_app/settings/organization/audit-log")({
  loader: ({ context }) =>
    context.organizationId === undefined
      ? undefined
      : context.queryClient.infiniteQuery(auditQueries.list(context.organizationId)),
  head: pageHead("settings:audit.title"),
  component: AuditLogRoute,
})

function AuditLogRoute() {
  const { t, i18n } = useTranslation("settings")
  const { organizationId } = useActiveOrganization()
  const query = useInfiniteQuery(auditQueries.list(organizationId))
  if (organizationId === undefined) return null
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []

  return (
    <>
      <PageHeader title={t("audit.title")} />
      <SettingsPage>
        <SettingsCard title={t("audit.title")} description={t("audit.description")}>
          {query.isPending ? (
            <QueryPendingSkeleton />
          ) : query.isError ? (
            <QueryError onRetry={() => void query.refetch()} />
          ) : entries.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("audit.empty.title")}</EmptyTitle>
                <EmptyDescription>{t("audit.empty.description")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("audit.columns.time")}</TableHead>
                  <TableHead>{t("audit.columns.actor")}</TableHead>
                  <TableHead>{t("audit.columns.action")}</TableHead>
                  <TableHead>{t("audit.columns.target")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => {
                  const target =
                    Option.getOrUndefined(entry.targetLabel) ??
                    Option.getOrUndefined(entry.targetId)
                  return (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatTime(entry.occurredAt, i18n.language)}
                      </TableCell>
                      <TableCell className="truncate">
                        {auditActorLabel(t, entry.actorType, entry.actorLabel)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {auditActionLabel(t, entry.action)}
                      </TableCell>
                      <TableCell className="truncate">{target ?? t("audit.noTarget")}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
          {entries.length > 0 ? (
            <div className="p-4">
              <LoadMoreButton query={query} label={t("audit.loadMore")} />
            </div>
          ) : null}
        </SettingsCard>
      </SettingsPage>
    </>
  )
}
