import {
  QueryErrorResetBoundary,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from "@tanstack/react-query"
import { Suspense, type ReactNode } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { useTranslation } from "react-i18next"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Spinner } from "@/components/ui/spinner.tsx"

function QueryPendingSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-8">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  )
}

export function RefetchErrorBanner({
  onRetry,
  className,
}: {
  readonly onRetry: () => unknown
  readonly className?: string
}) {
  const { t } = useTranslation("common")
  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription className="text-sm">{t("query.errorDescription")}</AlertDescription>
      <AlertAction>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void onRetry()
          }}
        >
          {t("query.retry")}
        </Button>
      </AlertAction>
    </Alert>
  )
}

export function QueryError({
  title,
  description,
  onRetry,
}: {
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly onRetry?: () => void
}) {
  const { t } = useTranslation("common")
  const text = description ?? t("query.errorDescription")
  return (
    <Empty role="alert">
      <EmptyHeader>
        <EmptyTitle>{title ?? t("query.error")}</EmptyTitle>
        {text !== "" ? <EmptyDescription>{text}</EmptyDescription> : null}
      </EmptyHeader>
      {onRetry !== undefined ? (
        <Button variant="outline" onClick={onRetry}>
          {t("query.retry")}
        </Button>
      ) : null}
    </Empty>
  )
}

export function QueryFallback({
  query,
  pendingFallback,
}: {
  readonly query: Pick<UseQueryResult<unknown, unknown>, "isPending" | "isLoadingError" | "refetch">
  readonly pendingFallback?: ReactNode
}) {
  if (query.isPending) return pendingFallback ?? <QueryPendingSkeleton />
  if (query.isLoadingError) return <QueryError onRetry={() => void query.refetch()} />
  return null
}

export function LoadMoreButton({
  query,
  label,
  loadingLabel,
}: {
  readonly query: Pick<
    UseInfiniteQueryResult<unknown, unknown>,
    "hasNextPage" | "isFetchingNextPage" | "fetchNextPage"
  >
  readonly label?: string
  readonly loadingLabel?: string
}) {
  const { t } = useTranslation("common")
  if (!query.hasNextPage) return null
  return (
    <div className="flex justify-center">
      <Button
        variant="outline"
        disabled={query.isFetchingNextPage}
        onClick={() => {
          void query.fetchNextPage()
        }}
      >
        {query.isFetchingNextPage ? <Spinner /> : null}
        {query.isFetchingNextPage
          ? (loadingLabel ?? t("query.loading"))
          : (label ?? t("query.loadMore"))}
      </Button>
    </div>
  )
}

export function AsyncBoundary({
  resetKey,
  pendingFallback,
  errorFallback,
  children,
}: {
  readonly resetKey?: string
  readonly pendingFallback?: ReactNode
  readonly errorFallback?: (reset: () => void) => ReactNode
  readonly children: ReactNode
}) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary
          resetKeys={resetKey === undefined ? [] : [resetKey]}
          onReset={reset}
          fallbackRender={({ resetErrorBoundary }) =>
            errorFallback !== undefined ? (
              errorFallback(resetErrorBoundary)
            ) : (
              <QueryError onRetry={resetErrorBoundary} />
            )
          }
        >
          <Suspense fallback={pendingFallback ?? <QueryPendingSkeleton />}>{children}</Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}
