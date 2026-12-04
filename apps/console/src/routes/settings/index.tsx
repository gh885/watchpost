import { createFileRoute } from "@tanstack/react-router"

import { SettingsPage } from "#/domains/settings/SettingsPage.tsx"

export const Route = createFileRoute("/settings/")({
  head: ({ match }) => {
    const { t } = match.context.i18n

    return {
      meta: [
        {
          title: t("app:pageTitle", { app: t("app:title"), page: t("settings:title") }),
        },
      ],
    }
  },
  component: SettingsPage,
})
