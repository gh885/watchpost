import { Link } from "@tanstack/react-router"
import type { AlertHitView, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { SettingsCard } from "@/components/settings-card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

import { RECENT_ALERT_LIMIT } from "./queries.ts"

export function AlertHitsCard({
  projectId,
  hits,
}: {
  readonly projectId: ProjectId
  readonly hits: readonly AlertHitView[]
}) {
  const { t, i18n } = useTranslation("settings")

  return (
    <SettingsCard
      title={t("alerts.hits.title")}
      description={t("alerts.hits.description", { limit: RECENT_ALERT_LIMIT })}
    >
      {hits.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("alerts.hits.empty")}</EmptyTitle>
            <EmptyDescription>{t("alerts.hits.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table data-density="compact">
          <TableHeader>
            <TableRow>
              <TableHead>{t("alerts.hits.firedAt")}</TableHead>
              <TableHead>{t("alerts.hits.rule")}</TableHead>
              <TableHead>{t("alerts.hits.issue")}</TableHead>
              <TableHead className="text-right">{t("alerts.hits.observed")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {hits.map((hit) => (
              <TableRow key={hit.id}>
                <TableCell data-tone="muted">{formatTime(hit.firedAt, i18n.language)}</TableCell>
                <TableCell>{hit.ruleName}</TableCell>
                <TableCell>
                  <Link
                    to="/issues/$issueId"
                    params={{ issueId: hit.issueId }}
                    search={{ projectId }}
                    className="underline-offset-2 hover:underline"
                  >
                    {hit.issueId.slice(0, 8)}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{hit.observed}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SettingsCard>
  )
}
