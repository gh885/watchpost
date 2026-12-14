import { useTranslation } from "react-i18next"

import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Skeleton } from "@/index.ts"

export function QueryState({
  pending = false,
  error,
  emptyTitle,
  emptyDescription,
  onRetry,
}: {
  readonly pending?: boolean
  readonly error?: unknown
  readonly emptyTitle?: string
  readonly emptyDescription?: string
  readonly onRetry?: () => void
}) {
  const { t } = useTranslation("common")
  const hasError = error !== undefined && error !== null
  if (pending)
    return (
      <output aria-label={t("query.loading")} className="flex flex-col gap-3 p-8">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </output>
    )
  return (
    <Empty role={hasError ? "alert" : undefined}>
      <EmptyHeader>
        <EmptyTitle>{hasError ? t("query.error") : (emptyTitle ?? t("projects.empty"))}</EmptyTitle>
        <EmptyDescription>
          {hasError
            ? t("query.errorDescription")
            : (emptyDescription ?? t("projects.emptyDescription"))}
        </EmptyDescription>
      </EmptyHeader>
      {hasError && onRetry !== undefined ? (
        <Button variant="outline" onClick={onRetry}>
          {t("query.retry")}
        </Button>
      ) : null}
    </Empty>
  )
}
