import {
  QueryClientProvider,
  useQueryErrorResetBoundary,
  type QueryClient,
} from "@tanstack/react-query"
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  redirect,
  retainSearchParams,
  useMatches,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router"
import type { i18n as I18nInstance } from "i18next"
import { lazy, Suspense } from "react"
import { I18nextProvider, useTranslation } from "react-i18next"

import { sessionQueries } from "#/auth/client.ts"
import { ensureConsoleContext } from "#/domains/projects/queries.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { ConsoleLayout } from "#/layout/ConsoleLayout.tsx"
import { QueryError } from "#/shared/query/feedback.tsx"
import { buttonVariants, ThemeProvider, Toaster, TooltipProvider } from "@/index.ts"

const AuthLayout = lazy(() => import("#/auth/layout.tsx").then((m) => ({ default: m.AuthLayout })))

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
  i18n: I18nInstance
}>()({
  validateSearch: parseProjectSearch,
  search: { middlewares: [retainSearchParams(["projectId"])] },
  beforeLoad: async ({ context, location }) => {
    if (location.pathname === "/login") {
      const session = await context.queryClient.query(sessionQueries.current())
      if (session !== null) throw redirect({ to: "/issues", search: {} })
      return
    }
    if (location.pathname === "/reset-password") return
    await ensureConsoleContext(context.queryClient)
  },
  head: ({ match }) => {
    const { t } = match.context.i18n
    return {
      meta: [{ title: t("app:title") }, { name: "description", content: t("app:description") }],
    }
  },
  component: RootLayout,
  notFoundComponent: () => <NotFoundFallback />,
  errorComponent: RootErrorFallback,
})

function RootProviders({ children }: { readonly children: React.ReactNode }) {
  const { queryClient, i18n } = Route.useRouteContext()
  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider>
          <Toaster closeLabel={i18n.t("common:actions.closeNotification")}>
            <TooltipProvider delay={200}>{children}</TooltipProvider>
          </Toaster>
        </ThemeProvider>
      </I18nextProvider>
    </QueryClientProvider>
  )
}

function RootLayout() {
  const isAuthLayout = useMatches({
    select: (matches) => matches.some((match) => match.staticData.layout === "auth"),
  })

  return (
    <RootProviders>
      <HeadContent />
      {isAuthLayout ? (
        <Suspense fallback={<div className="min-h-dvh bg-background" />}>
          <AuthLayout>
            <Outlet />
          </AuthLayout>
        </Suspense>
      ) : (
        <ConsoleLayout>
          <Outlet />
        </ConsoleLayout>
      )}
    </RootProviders>
  )
}

function RootErrorFallback({ reset }: ErrorComponentProps) {
  return (
    <RootProviders>
      <RouteErrorView reset={reset} />
    </RootProviders>
  )
}

function RouteErrorView({ reset }: { readonly reset: () => void }) {
  const router = useRouter()
  const { reset: resetQueries } = useQueryErrorResetBoundary()
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6">
      <QueryError
        onRetry={() => {
          resetQueries()
          reset()
          void router.invalidate()
        }}
      />
    </div>
  )
}

function NotFoundFallback() {
  const { t } = useTranslation("app")
  return (
    <div className="flex flex-1 flex-col items-start gap-3 p-6">
      <p className="text-xs text-muted-foreground">{t("notFound.code")}</p>
      <h2 className="text-lg">{t("notFound.title")}</h2>
      <p className="text-sm text-muted-foreground">{t("notFound.description")}</p>
      <Link to="/issues" search={{}} className={buttonVariants({ size: "sm" })}>
        {t("notFound.back")}
      </Link>
    </div>
  )
}
