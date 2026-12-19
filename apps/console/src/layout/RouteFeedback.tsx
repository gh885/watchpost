import { useQueryErrorResetBoundary } from "@tanstack/react-query"
import { Link, useBlocker, useRouter, type ErrorComponentProps } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { QueryError } from "#/shared/query/feedback.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { buttonVariants, Skeleton } from "@/index.ts"

export function RouteError({
  reset,
  title,
  fullScreen = false,
}: Pick<ErrorComponentProps, "reset"> & {
  readonly title?: string
  readonly fullScreen?: boolean
}) {
  const router = useRouter()
  const { reset: resetQueries } = useQueryErrorResetBoundary()

  return (
    <div
      className={
        fullScreen
          ? "flex min-h-dvh items-center justify-center bg-background p-6"
          : "flex min-h-0 flex-1 items-center justify-center p-6"
      }
    >
      <QueryError
        {...(title === undefined ? {} : { title })}
        onRetry={() => {
          resetQueries()
          reset()
          void router.invalidate()
        }}
      />
    </div>
  )
}

export function RouteNotFound({
  title,
  description,
  backTo = "/issues",
  backLabel,
  fullScreen = false,
}: {
  readonly title?: string
  readonly description?: string
  readonly backTo?: "/issues" | "/settings/organization/projects"
  readonly backLabel?: string
  readonly fullScreen?: boolean
}) {
  const { t } = useTranslation("app")
  return (
    <div
      className={
        fullScreen
          ? "flex min-h-dvh flex-col items-start justify-center gap-3 bg-background p-6"
          : "flex min-h-0 flex-1 flex-col items-start gap-3 p-6"
      }
    >
      <p className="text-xs text-muted-foreground">{t("notFound.code")}</p>
      <h2 className="text-lg">{title ?? t("notFound.title")}</h2>
      <p className="text-sm text-muted-foreground">{description ?? t("notFound.description")}</p>
      <Link to={backTo} search={{}} className={buttonVariants({ size: "sm" })}>
        {backLabel ?? t("notFound.back")}
      </Link>
    </div>
  )
}

export function UnsavedChangesBlocker({ when }: { readonly when: boolean }) {
  const { t } = useTranslation("common")
  const blocker = useBlocker({
    shouldBlockFn: () => when,
    enableBeforeUnload: () => when,
    withResolver: true,
  })

  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.status === "blocked") blocker.reset()
      }}
      title={t("unsavedChanges.title")}
      description={t("unsavedChanges.description")}
      confirmLabel={t("unsavedChanges.leave")}
      onConfirm={() => {
        if (blocker.status === "blocked") blocker.proceed()
      }}
    />
  )
}

export function PagePending() {
  return (
    <>
      <div className="flex h-header flex-none items-center border-b bg-surface px-4">
        <Skeleton className="h-5 w-40" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-6">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </>
  )
}

export function ConsolePending() {
  return (
    <div className="flex h-dvh w-full bg-background">
      <div className="hidden w-rail flex-none flex-col items-center gap-3 border-r bg-card py-3 lg:flex">
        <Skeleton className="size-8" />
        <Skeleton className="size-8" />
        <Skeleton className="size-8" />
      </div>
      <div className="hidden w-50.25 flex-none flex-col gap-2 border-r bg-surface p-3 lg:flex">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="mt-2 h-5 w-full" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-5/6" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <PagePending />
      </div>
    </div>
  )
}
