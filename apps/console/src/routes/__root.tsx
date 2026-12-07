import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Scripts,
  Outlet,
  retainSearchParams,
  useMatches,
} from "@tanstack/react-router"
import type { i18n as I18nInstance } from "i18next"
import { I18nextProvider, useTranslation } from "react-i18next"

import { buttonVariants, ThemeProvider, ThemeScript, Toaster, TooltipProvider } from "@watchpost/ui"

import { AuthLayout } from "#/auth/layout.tsx"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { ConsoleLayout } from "#/layout/ConsoleLayout.tsx"

import appCss from "#/styles.css?url"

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
        { title: t("app:title") },
        { name: "description", content: t("app:description") },
      ],
      links: [{ rel: "stylesheet", href: appCss }],
    }
  },
  shellComponent: RootDocument,
  notFoundComponent: NotFound,
  errorComponent: ErrorBoundary,
})

function RootLayout() {
  const isAuthLayout = useMatches({
    select: (matches) => matches.some((match) => match.staticData.layout === "auth"),
  })

  return isAuthLayout ? (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  ) : (
    <ConsoleLayout>
      <Outlet />
    </ConsoleLayout>
  )
}

function NotFound() {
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

function ErrorBoundary() {
  const { t } = useTranslation("app")

  return (
    <div className="flex flex-1 flex-col items-start gap-3 p-6">
      <p className="text-xs text-muted-foreground">{t("error.code")}</p>
      <h2 className="text-lg">{t("error.title")}</h2>
      <p className="text-sm text-muted-foreground">{t("error.description")}</p>
      <Link to="/issues" search={{}} className={buttonVariants({ size: "sm" })}>
        {t("error.back")}
      </Link>
    </div>
  )
}

function RootDocument({ children }: { readonly children: React.ReactNode }) {
  const { queryClient, i18n } = Route.useRouteContext()

  return (
    <html lang={i18n.language} data-color-scheme="light" suppressHydrationWarning>
      <head>
        <ThemeScript />
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <I18nextProvider i18n={i18n}>
            <ThemeProvider>
              <TooltipProvider delay={200}>
                {children}
                <Toaster position="bottom-right" />
              </TooltipProvider>
            </ThemeProvider>
          </I18nextProvider>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  )
}
