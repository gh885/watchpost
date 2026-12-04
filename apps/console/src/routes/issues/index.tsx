import { createFileRoute } from "@tanstack/react-router"

import { IssuesPage } from "#/domains/issues/IssuesPage.tsx"
import { parseIssuesSearch } from "#/domains/issues/model.ts"

export const Route = createFileRoute("/issues/")({
  validateSearch: parseIssuesSearch,
  head: ({ match }) => {
    const { t } = match.context.i18n

    return {
      meta: [
        {
          title: t("app:pageTitle", { app: t("app:title"), page: t("issues:title") }),
        },
      ],
    }
  },
  component: IssuesRoute,
})

function IssuesRoute() {
  const search = Route.useSearch()

  return <IssuesPage search={search} />
}
