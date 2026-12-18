import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Skeleton } from "@/index.ts"

export function QueryState({
  pending = false,
  error,
  errorTitle,
  errorDescription,
  emptyTitle,
  emptyDescription,
  onRetry,
}: {
  readonly pending?: boolean
  readonly error?: unknown
  readonly errorTitle?: string | undefined
  readonly errorDescription?: string | undefined
  readonly emptyTitle?: string | undefined
  readonly emptyDescription?: string | undefined
  readonly onRetry?: (() => void) | undefined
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
  const description = hasError
    ? (errorDescription ?? t("query.errorDescription"))
    : (emptyDescription ?? t("projects.emptyDescription"))
  return (
    <Empty role={hasError ? "alert" : undefined}>
      <EmptyHeader>
        <EmptyTitle>
          {hasError ? (errorTitle ?? t("query.error")) : (emptyTitle ?? t("projects.empty"))}
        </EmptyTitle>
        {description !== "" ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {hasError && onRetry !== undefined ? (
        <Button variant="outline" onClick={onRetry}>
          {t("query.retry")}
        </Button>
      ) : null}
    </Empty>
  )
}

export function QueryBoundary<T>({
  query,
  isEmpty,
  emptyTitle,
  emptyDescription,
  pendingFallback,
  children,
}: {
  readonly query: {
    readonly data: T | undefined
    readonly isPending: boolean
    readonly isError: boolean
    readonly error: unknown
    readonly refetch: () => unknown
  }
  readonly isEmpty?: (data: T) => boolean
  readonly emptyTitle?: string
  readonly emptyDescription?: string
  readonly pendingFallback?: ReactNode
  readonly children: (data: T) => ReactNode
}) {
  if (query.isPending) return pendingFallback ?? <QueryState pending />
  if (query.isError)
    return (
      <QueryState
        error={query.error}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  if (query.data === undefined || isEmpty?.(query.data) === true)
    return <QueryState emptyTitle={emptyTitle} emptyDescription={emptyDescription} />
  return children(query.data)
}

export function RefetchErrorBanner({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useTranslation("common")
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 border-b bg-card px-4 py-2 text-sm text-destructive"
    >
      <span>{t("query.errorDescription")}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("query.retry")}
      </Button>
    </div>
  )
}

export function LoadMoreButton({
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  label,
  loadingLabel,
}: {
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onLoadMore: () => void
  readonly label: string
  readonly loadingLabel?: string
}) {
  const { t } = useTranslation("common")
  if (!hasNextPage) return null
  return (
    <div className="flex justify-center">
      <Button variant="outline" disabled={isFetchingNextPage} onClick={onLoadMore}>
        {isFetchingNextPage ? (loadingLabel ?? t("query.loading")) : label}
      </Button>
    </div>
  )
}
