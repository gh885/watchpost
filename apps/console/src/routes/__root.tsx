import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  retainSearchParams,
  Scripts,
  useMatches,
} from "@tanstack/react-router"
import type { i18n as I18nInstance } from "i18next"
import { lazy, Suspense } from "react"
import { I18nextProvider, useTranslation } from "react-i18next"

import { parseProjectSearch } from "#/domains/projects/search.ts"
import { ConsoleLayout } from "#/layout/ConsoleLayout.tsx"
import { buttonVariants, ThemeProvider, ThemeScript, Toaster, TooltipProvider } from "@/index.ts"

import appCss from "#/styles.css?url"

const AuthLayout = lazy(() => import("#/auth/layout.tsx").then((m) => ({ default: m.AuthLayout })))

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
  i18n: I18nInstance
}>()({
  validateSearch: parseProjectSearch,
  search: { middlewares: [retainSearchParams(["projectId"])] },
  component: RootLayout,
  head: ({ match }) => {
    const { t } = match.context.i18n
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "text-scale", content: "scale" },
        { title: t("app:title") },
        { name: "description", content: t("app:description") },
      ],
      links: [{ rel: "stylesheet", href: appCss }],
    }
  },
  shellComponent: RootDocument,
  notFoundComponent: () => <RouteFallback kind="notFound" />,
  errorComponent: () => <RouteFallback kind="error" />,
})

function RootLayout() {
  const isAuthLayout = useMatches({
    select: (matches) => matches.some((match) => match.staticData.layout === "auth"),
  })

  return isAuthLayout ? (
    <Suspense fallback={<div className="min-h-dvh bg-background" />}>
      <AuthLayout>
        <Outlet />
      </AuthLayout>
    </Suspense>
  ) : (
    <ConsoleLayout>
      <Outlet />
    </ConsoleLayout>
  )
}

function RouteFallback({ kind }: { readonly kind: "notFound" | "error" }) {
  const { t } = useTranslation("app")
  const [code, title, description, back] =
    kind === "notFound"
      ? [t("notFound.code"), t("notFound.title"), t("notFound.description"), t("notFound.back")]
      : [t("error.code"), t("error.title"), t("error.description"), t("error.back")]

  return (
    <div className="flex flex-1 flex-col items-start gap-3 p-6">
      <p className="text-xs text-muted-foreground">{code}</p>
      <h2 className="text-lg">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
      <Link to="/issues" search={{}} className={buttonVariants({ size: "sm" })}>
        {back}
      </Link>
    </div>
  )
}

function RootDocument({ children }: { readonly children: React.ReactNode }) {
  const { queryClient, i18n } = Route.useRouteContext()

  return (
    <html lang={i18n.language} data-color-scheme="dark" suppressHydrationWarning>
      <head>
        <ThemeScript />
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <I18nextProvider i18n={i18n}>
            <ThemeProvider>
              <Toaster closeLabel={i18n.t("common:actions.closeNotification")}>
                <TooltipProvider delay={200}>{children}</TooltipProvider>
              </Toaster>
            </ThemeProvider>
          </I18nextProvider>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  )
}
