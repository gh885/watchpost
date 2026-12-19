import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { SettingsPlaceholder } from "#/domains/settings/SettingsPlaceholder.tsx"
import { settingsSectionLabel } from "#/layout/nav.ts"
import { pageTitle } from "#/shared/lib/route.ts"

export const Route = createFileRoute("/_app/settings/organization/$section")({
  head: ({ match }) => ({
    meta: [
      {
        title: pageTitle(
          match.context.i18n,
          match.context.i18n.t("nav:settings.scopes.organization"),
        ),
      },
    ],
  }),
  component: OrganizationSectionRoute,
})

function OrganizationSectionRoute() {
  const { section } = Route.useParams()
  const { t } = useTranslation("nav")
  return <SettingsPlaceholder title={settingsSectionLabel(t, "organization", section, "")} />
}
