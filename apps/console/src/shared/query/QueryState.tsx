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
  const hasError = error !== undefined && error !== null
  if (pending)
    return (
      <output aria-label={t("query.loading")} className="flex justify-center p-8">
        <Spinner />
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
