import { createFileRoute } from "@tanstack/react-router"

import { IssueDetailPage } from "#/domains/issues/IssueDetailPage.tsx"

export const Route = createFileRoute("/issues/$issueId")({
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
  component: IssueDetail,
})

function IssueDetail() {
  const { issueId } = Route.useParams()

  return <IssueDetailPage issueId={issueId} />
}
