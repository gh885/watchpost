import { createFileRoute } from "@tanstack/react-router"

import { EventsPage } from "#/domains/events/EventsPage.tsx"

export const Route = createFileRoute("/events/")({
  head: ({ match }) => {
    const { t } = match.context.i18n

    return {
      meta: [
        {
          title: t("app:pageTitle", { app: t("app:title"), page: t("events:title") }),
        },
      ],
    }
  },
  component: EventsPage,
})
