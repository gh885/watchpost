import { createFileRoute, notFound } from "@tanstack/react-router"

import { hasSettingsSection, settingsSectionLabel } from "#/layout/settings-nav.ts"
import { SettingsSectionPlaceholder } from "#/layout/SettingsSectionPlaceholder.tsx"
import { pageHeadTitle } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/account/$section")({
  beforeLoad: ({ params }) => {
    if (!hasSettingsSection("account", params.section)) throw notFound()
  },
  head: ({ match, params }) =>
    pageHeadTitle(
      match.context.i18n,
      settingsSectionLabel(match.context.i18n.t, "account", params.section),
    ),
  component: AccountSectionRoute,
})

function AccountSectionRoute() {
  const { section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="account" section={section} />
}
