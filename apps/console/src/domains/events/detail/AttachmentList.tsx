import {
  isPreviewableImageContentType,
  type EventAttachment,
  type ProjectId,
} from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { eventAttachmentDownloadUrl, useDeleteEventAttachment } from "#/domains/events/queries.ts"
import { formatBytes, formatTime } from "#/shared/format.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

export function AttachmentList({
  projectId,
  attachments,
  canWrite = false,
  showEvent = false,
  onSelectEvent,
}: {
  readonly projectId: ProjectId
  readonly attachments: readonly EventAttachment[]
  readonly canWrite?: boolean
  readonly showEvent?: boolean
  readonly onSelectEvent?: ((eventId: EventAttachment["event_id"]) => void) | undefined
}) {
  const { t, i18n } = useTranslation("events")
  const remove = useDeleteEventAttachment(projectId)
  const [deleting, setDeleting] = useState<EventAttachment | undefined>(undefined)

  if (attachments.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("attachments.empty")}</EmptyTitle>
          <EmptyDescription>{t("attachments.emptyDescription")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("attachments.name")}</TableHead>
              <TableHead>{t("attachments.type")}</TableHead>
              <TableHead>{t("attachments.size")}</TableHead>
              {showEvent && <TableHead>{t("attachments.event")}</TableHead>}
              <TableHead>{t("attachments.receivedAt")}</TableHead>
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {attachments.map((item) => {
              const downloadUrl = eventAttachmentDownloadUrl(projectId, item.event_id, item.id)
              const previewable = isPreviewableImageContentType(item.content_type)
              const previewUrl = eventAttachmentDownloadUrl(projectId, item.event_id, item.id, true)
              return (
                <TableRow key={item.id}>
                  <TableCell className="max-w-72">
                    <div className="flex items-center gap-2">
                      {previewable && (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 overflow-hidden rounded border bg-background"
                          aria-label={t("attachments.preview")}
                        >
                          <img
                            src={previewUrl}
                            alt={item.name}
                            loading="lazy"
                            className="size-8 object-cover"
                          />
                        </a>
                      )}
                      <span
                        className="truncate font-mono text-xs text-foreground"
                        title={item.name}
                      >
                        {item.name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs">
                      {item.content_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatBytes(item.size)}
                    </span>
                  </TableCell>
                  {showEvent && (
                    <TableCell>
                      {onSelectEvent !== undefined ? (
                        <Button
                          variant="link"
                          size="xs"
                          className="font-mono text-xs"
                          onClick={() => {
                            onSelectEvent(item.event_id)
                          }}
                        >
                          {item.event_id.slice(0, 8)}
                        </Button>
                      ) : (
                        <span className="font-mono text-xs">{item.event_id.slice(0, 8)}</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {formatTime(item.received_at, i18n.language)}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="xs"
                        render={
                          <a
                            href={downloadUrl}
                            download={item.name}
                            aria-label={t("attachments.download")}
                          />
                        }
                      >
                        {t("attachments.download")}
                      </Button>
                      {canWrite && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setDeleting(item)
                          }}
                        >
                          {t("attachments.delete")}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
        title={t("attachments.deleteTitle")}
        description={t("attachments.deleteDescription")}
        confirmLabel={t("attachments.deleteConfirm")}
        cancelLabel={t("attachments.deleteCancel")}
        pending={remove.isPending}
        error={remove.isError ? t("attachments.deleteError") : undefined}
        destructive
        onConfirm={() => {
          if (deleting === undefined) return
          remove.mutate(
            { eventId: deleting.event_id, attachmentId: deleting.id },
            {
              onSuccess: () => {
                setDeleting(undefined)
              },
            },
          )
        }}
      />
    </div>
  )
}
