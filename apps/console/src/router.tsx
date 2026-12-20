import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { I18nextProvider } from "react-i18next"

import type { SectionId, SettingsScope } from "#/layout/nav.ts"
import { PagePending, RouteError } from "#/layout/RouteFeedback.tsx"
import { getI18n } from "#/shared/i18n/i18n.ts"
import { ThemeProvider, Toaster, TooltipProvider } from "@/index.ts"

import { routeTree } from "./routeTree.gen.ts"

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        retry: false,
      },
    },
  })
  const i18n = getI18n()

  return createRouter({
    routeTree,
    context: { queryClient, i18n },
    scrollRestoration: true,
    scrollToTopSelectors: ["window", '[data-scroll-restoration-id="console-scroll"]'],
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingMs: 200,
    defaultPendingMinMs: 300,
    defaultPendingComponent: PagePending,
    defaultErrorComponent: RouteError,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider>
            <Toaster closeLabel={i18n.t("common:actions.closeNotification")}>
              <TooltipProvider delay={200}>{children}</TooltipProvider>
            </Toaster>
          </ThemeProvider>
        </I18nextProvider>
      </QueryClientProvider>
    ),
  })
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    readonly section?: SectionId
    readonly settingsScope?: SettingsScope
  }

  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
