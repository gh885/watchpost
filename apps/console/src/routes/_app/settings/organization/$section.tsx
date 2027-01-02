import { createFileRoute, notFound } from "@tanstack/react-router"

import { hasSettingsSection, settingsSectionLabel } from "#/layout/settings-nav.ts"
import { SettingsSectionPlaceholder } from "#/layout/SettingsSectionPlaceholder.tsx"
import { pageHeadTitle } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/organization/$section")({
  beforeLoad: ({ params }) => {
    if (!hasSettingsSection("organization", params.section)) throw notFound()
  },
  head: ({ match, params }) =>
    pageHeadTitle(
      match.context.i18n,
      settingsSectionLabel(match.context.i18n.t, "organization", params.section),
    ),
  component: OrganizationSectionRoute,
})

function OrganizationSectionRoute() {
  const { section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="organization" section={section} />
}
