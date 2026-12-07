import { useTranslation } from "react-i18next"
import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Spinner } from "@watchpost/ui"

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
  if (pending)
    return (
      <div role="status" aria-label={t("query.loading")} className="flex justify-center p-8">
        <Spinner />
      </div>
    )
  return (
    <Empty role={error ? "alert" : undefined}>
      <EmptyHeader>
        <EmptyTitle>{error ? t("query.error") : (emptyTitle ?? t("projects.empty"))}</EmptyTitle>
        <EmptyDescription>
          {error
            ? t("query.errorDescription")
            : (emptyDescription ?? t("projects.emptyDescription"))}
        </EmptyDescription>
      </EmptyHeader>
      {error && onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          {t("query.retry")}
        </Button>
      ) : null}
    </Empty>
  )
}
