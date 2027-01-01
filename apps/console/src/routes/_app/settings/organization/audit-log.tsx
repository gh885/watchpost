import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/auth/organization.ts"
import { AuditLogTable } from "#/domains/audit/AuditLogTable.tsx"
import { auditQueries } from "#/domains/audit/queries.ts"
import { LoadMoreButton, QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { SettingsCard, SettingsPage } from "@/components/settings-card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export const Route = createFileRoute("/_app/settings/organization/audit-log")({
  loader: ({ context }) =>
    context.organizationId === undefined
      ? undefined
      : context.queryClient.infiniteQuery(auditQueries.list(context.organizationId)),
  head: pageHead("settings:audit.title"),
  component: AuditLogRoute,
})

function AuditLogRoute() {
  const { t } = useTranslation("settings")
  const { organizationId } = useActiveOrganization()
  const query = useInfiniteQuery(auditQueries.list(organizationId))
  if (organizationId === undefined) return null
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []

  return (
    <>
      <PageHeader title={t("audit.title")} />
      <SettingsPage>
        <SettingsCard title={t("audit.title")} description={t("audit.description")}>
          {query.isPending && <QueryPendingSkeleton />}
          {query.isError && <QueryError onRetry={() => void query.refetch()} />}
          {query.isSuccess && entries.length === 0 && (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("audit.empty.title")}</EmptyTitle>
                <EmptyDescription>{t("audit.empty.description")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {query.isSuccess && entries.length > 0 && <AuditLogTable entries={entries} />}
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
