import { IconChevron } from "@sentry/icons/chevron"
import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
  Button,
  ButtonGroup,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@watchpost/ui"

import { IconSeer } from "@sentry/icons/seer"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { issueViewLabels } from "#/layout/nav.ts"

import { IssuesToolbar } from "./IssuesToolbar.tsx"
import { IssuesTable } from "./IssuesTable.tsx"
import { PREVIEW_ISSUES, previewMessage } from "./preview.ts"
import type { IssuesSearch } from "./model.ts"

export function IssuesPage({ search }: { readonly search: IssuesSearch }) {
  const { t } = useTranslation("issues")
  const { t: tn } = useTranslation("nav")
  const navigate = useNavigate({ from: "/issues/" })
  const [selected, setSelected] = useState<ReadonlyArray<string>>([])
  const [realtime, setRealtime] = useState(false)
  const [projectSelected, setProjectSelected] = useState(true)
  const [environment, setEnvironment] = useState("all")
  const query = search.query ?? "is:unresolved"
  const view = search.view ?? "feed"
  const unavailable = ["metrics", "feedback", "autofix", "recent", "views"].some(
    (value) => value === view,
  )
  const textQuery = query
    .replace(/is:\w+/g, "")
    .trim()
    .toLowerCase()
  const rows = PREVIEW_ISSUES.filter(
    (issue) =>
      projectSelected &&
      environment === "all" &&
      !unavailable &&
      (search.status === undefined || search.status === issue.status) &&
      !query.includes("is:resolved") &&
      !query.includes("is:ignored") &&
      (view !== "warnings" || issue.level === "warning") &&
      (view !== "errors" || issue.level === "error") &&
      `${issue.type} ${previewMessage(issue.message, t)} ${issue.id} ${issue.path}`
        .toLowerCase()
        .includes(textQuery),
  ).toSorted((a, b) =>
    search.sort === "events"
      ? b.events - a.events
      : search.sort === "lastSeen"
        ? a.lastSeen - b.lastSeen
        : 0,
  )

  return (
    <>
      <PageHeader
        title={issueViewLabels(tn)[view]}
        actions={
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label={realtime ? t("feed.pause") : t("feed.realtime")}
              aria-pressed={realtime}
              onClick={() => setRealtime(!realtime)}
            >
              {realtime ? (
                <IconPause aria-hidden="true" className="size-3.5" />
              ) : (
                <IconPlay aria-hidden="true" className="size-3.5" />
              )}
            </Button>
            <Button
              variant="outline"
              size="default"
              aria-label={t("feed.askSeer")}
              onClick={() => toast(t("feed.seerUnavailable"))}
            >
              <IconSeer aria-hidden="true" className="size-3.5" />
              <span>{t("feed.askSeer")}</span>
            </Button>
            <Button
              variant="ghost"
              size="default"
              aria-label={t("feed.feedback")}
              onClick={() => toast(tn("preview.description"))}
            >
              <IconMegaphone aria-hidden="true" className="size-3.5" />
              <span>{t("feed.feedback")}</span>
            </Button>
          </>
        }
      />
      <div className="console-issues-body pt-3 px-4 pb-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="console-issues-toolbar-container">
          <IssuesToolbar
            search={search}
            projectSelected={projectSelected}
            onProjectSelectedChange={setProjectSelected}
            environment={environment}
            onEnvironmentChange={setEnvironment}
          />
        </div>
        <div className="console-issues-content">
          <div className="console-feed-table overflow-hidden border rounded-md">
            <IssuesTable rows={rows} selected={selected} onSelectedChange={setSelected} />
            {rows.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("feed.noResults")}</EmptyTitle>
                  <EmptyDescription>{t("feed.noResultsDescription")}</EmptyDescription>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setProjectSelected(true)
                      setEnvironment("all")
                      void navigate({ search: {} })
                    }}
                  >
                    {t("feed.reset")}
                  </Button>
                </EmptyHeader>
              </Empty>
            )}
          </div>
          <div className="flex items-center justify-end gap-4 mt-4 text-muted-foreground">
            <span>
              {t("feed.pagination", {
                start: rows.length > 0 ? 1 : 0,
                end: rows.length,
                total: rows.length,
              })}
            </span>
            <ButtonGroup>
              <Button variant="outline" size="icon" aria-label={t("feed.previous")} disabled>
                <IconChevron aria-hidden="true" direction="left" />
              </Button>
              <Button variant="outline" size="icon" aria-label={t("feed.next")} disabled>
                <IconChevron aria-hidden="true" direction="right" />
              </Button>
            </ButtonGroup>
          </div>
        </div>
      </div>
    </>
  )
}
