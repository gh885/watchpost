import { QueryErrorResetBoundary } from "@tanstack/react-query"
import { Component, Suspense, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Skeleton,
  Spinner,
} from "@/index.ts"

const DEFAULT_PENDING = (
  <div className="flex flex-col gap-3 p-8">
    <Skeleton className="h-4 w-1/3" />
    <Skeleton className="h-4 w-2/3" />
    <Skeleton className="h-4 w-1/2" />
  </div>
)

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

export function LoadMoreButton({
  query,
  label,
  loadingLabel,
}: {
  readonly query: {
    readonly hasNextPage: boolean
    readonly isFetchingNextPage: boolean
    readonly fetchNextPage: () => unknown
  }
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

class ResettableErrorBoundary extends Component<
  {
    readonly onReset: () => void
    readonly fallback: (reset: () => void) => ReactNode
    readonly children: ReactNode
  },
  { readonly hasError: boolean }
> {
  override state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  reset = () => {
    this.props.onReset()
    this.setState({ hasError: false })
  }

  override render() {
    if (this.state.hasError) return this.props.fallback(this.reset)
    return this.props.children
  }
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
        <ResettableErrorBoundary
          key={resetKey}
          onReset={reset}
          fallback={errorFallback ?? ((retry) => <QueryError onRetry={retry} />)}
        >
          <Suspense fallback={pendingFallback ?? DEFAULT_PENDING}>{children}</Suspense>
        </ResettableErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}
