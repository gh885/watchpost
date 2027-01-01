import { Link } from "@tanstack/react-router"
import {
  isPreviewableImageContentType,
  type FeedbackSource,
  type ProjectId,
  type UserFeedback,
} from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  eventAttachmentDownloadUrl,
  useDeleteFeedback,
  useUpdateFeedbackStatus,
} from "#/domains/events/queries.ts"
import { formatBytes, formatTime } from "#/shared/format.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent, CardHeader } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { VirtualList } from "@/components/virtual/virtual-list.tsx"

const FEEDBACK_CARD_ESTIMATE = 180
const FEEDBACK_CARD_GAP = 12

const sourceLabel = (t: TFunction<"events">, source: FeedbackSource): string => {
  switch (source) {
    case "feedback":
      return t("feedback.sourceFeedback")
    case "user_report":
      return t("feedback.sourceUserReport")
    case "api":
      return t("feedback.sourceApi")
    default:
      return source satisfies never
  }
}

function FeedbackCard({
  projectId,
  item,
  canWrite,
  showIssueLink,
  onSelectEvent,
  pending,
  onToggleStatus,
  onDelete,
}: {
  readonly projectId: ProjectId
  readonly item: UserFeedback
  readonly canWrite: boolean
  readonly showIssueLink: boolean
  readonly onSelectEvent?: ((eventId: UserFeedback["event_id"]) => void) | undefined
  readonly pending: boolean
  readonly onToggleStatus: (item: UserFeedback) => void
  readonly onDelete: (item: UserFeedback) => void
}) {
  const { t, i18n } = useTranslation("events")
  const displayName = Option.getOrElse(item.name, () =>
    Option.getOrElse(item.email, () => t("feedback.anonymous")),
  )
  const email = Option.getOrUndefined(item.email)
  const url = Option.getOrUndefined(item.url)
  const environment = Option.getOrUndefined(item.environment)
  const release = Option.getOrUndefined(item.release)
  const issueId = Option.getOrUndefined(item.issue_id)
  const associatedEventId = Option.getOrUndefined(item.associated_event_id)

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-foreground">{displayName}</span>
            {email !== undefined && email !== displayName && (
              <span className="text-muted-foreground">{`<${email}>`}</span>
            )}
            <Badge variant={item.status === "resolved" ? "secondary" : "outline"}>
              {item.status === "resolved"
                ? t("feedback.statusResolved")
                : t("feedback.statusUnresolved")}
            </Badge>
            <Badge variant="outline" className="text-xs">
              {sourceLabel(t, item.source)}
            </Badge>
            {environment !== undefined && <Badge variant="outline">{environment}</Badge>}
            {release !== undefined && (
              <span className="font-mono text-xs text-muted-foreground">{release}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">
              {formatTime(item.timestamp, i18n.language)}
            </span>
            {canWrite && (
              <>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={pending}
                  onClick={() => {
                    onToggleStatus(item)
                  }}
                >
                  {item.status === "resolved" ? t("feedback.reopen") : t("feedback.resolve")}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    onDelete(item)
                  }}
                >
                  {t("feedback.delete")}
                </Button>
              </>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5 pt-0">
        <p className="text-sm whitespace-pre-wrap text-foreground">{item.message}</p>
        {(url !== undefined ||
          associatedEventId !== undefined ||
          (showIssueLink && issueId !== undefined)) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {url !== undefined && (
              <span className="max-w-lg truncate font-mono" title={url}>
                {url}
              </span>
            )}
            {associatedEventId !== undefined &&
              (onSelectEvent !== undefined ? (
                <Button
                  variant="link"
                  size="xs"
                  className="font-mono text-xs"
                  onClick={() => {
                    onSelectEvent(associatedEventId)
                  }}
                >
                  {t("feedback.viewEvent", { id: associatedEventId.slice(0, 8) })}
                </Button>
              ) : (
                <Link
                  to="/events/$eventId"
                  params={{ eventId: associatedEventId }}
                  search={{ projectId }}
                  className="font-mono underline underline-offset-2 hover:text-foreground"
                >
                  {t("feedback.viewEvent", { id: associatedEventId.slice(0, 8) })}
                </Link>
              ))}
            {showIssueLink && issueId !== undefined && (
              <Link
                to="/issues/$issueId"
                params={{ issueId }}
                search={{ projectId }}
                className="underline underline-offset-2 hover:text-foreground"
              >
                {t("feedback.viewIssue")}
              </Link>
            )}
          </div>
        )}
        {item.attachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {item.attachments.map((attachment) => {
              const previewable = isPreviewableImageContentType(attachment.content_type)
              const previewUrl = eventAttachmentDownloadUrl(
                projectId,
                attachment.event_id,
                attachment.id,
                true,
              )
              const downloadUrl = eventAttachmentDownloadUrl(
                projectId,
                attachment.event_id,
                attachment.id,
              )
              return (
                <a
                  key={attachment.id}
                  href={previewable ? previewUrl : downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded border bg-background px-2 py-1 text-xs text-foreground hover:bg-hover"
                >
                  {previewable && (
                    <img
                      src={previewUrl}
                      alt={attachment.name}
                      loading="lazy"
                      className="size-6 rounded-xs object-cover"
                    />
                  )}
                  <span className="max-w-44 truncate font-mono">{attachment.name}</span>
                  <span className="text-muted-foreground">{formatBytes(attachment.size)}</span>
                </a>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function FeedbackList({
  projectId,
  items,
  canWrite = false,
  showIssueLink = true,
  onSelectEvent,
}: {
  readonly projectId: ProjectId
  readonly items: readonly UserFeedback[]
  readonly canWrite?: boolean
  readonly showIssueLink?: boolean
  readonly onSelectEvent?: ((eventId: UserFeedback["event_id"]) => void) | undefined
}) {
  const { t } = useTranslation("events")
  const updateStatus = useUpdateFeedbackStatus(projectId)
  const remove = useDeleteFeedback(projectId)
  const [deleting, setDeleting] = useState<UserFeedback | undefined>(undefined)

  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("feedback.empty")}</EmptyTitle>
          <EmptyDescription>{t("feedback.emptyDescription")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {updateStatus.isError && (
        <Alert variant="destructive">
          <AlertDescription>{t("feedback.updateError")}</AlertDescription>
        </Alert>
      )}
      <VirtualList
        items={items}
        getKey={(item) => item.id}
        estimateSize={() => FEEDBACK_CARD_ESTIMATE}
        gap={FEEDBACK_CARD_GAP}
        renderItem={(item) => (
          <FeedbackCard
            projectId={projectId}
            item={item}
            canWrite={canWrite}
            showIssueLink={showIssueLink}
            onSelectEvent={onSelectEvent}
            pending={updateStatus.isPending}
            onToggleStatus={(target) => {
              updateStatus.mutate({
                feedbackId: target.id,
                status: target.status === "resolved" ? "unresolved" : "resolved",
              })
            }}
            onDelete={setDeleting}
          />
        )}
      />
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
        title={t("feedback.deleteTitle")}
        description={t("feedback.deleteDescription")}
        confirmLabel={t("feedback.deleteConfirm")}
        cancelLabel={t("feedback.deleteCancel")}
        pending={remove.isPending}
        error={remove.isError ? t("feedback.updateError") : undefined}
        destructive
        onConfirm={() => {
          if (deleting === undefined) return
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(undefined)
            },
          })
        }}
      />
    </div>
  )
}
